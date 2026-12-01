from datetime import timedelta
from unittest import mock
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import caches
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import SimpleRateThrottle

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch
from sales.services import create_sale_invoice

User = get_user_model()

LOCMEM_CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'security-tests',
    }
}


@override_settings(CACHES=LOCMEM_CACHES)
class BranchIsolationTests(APITestCase):
    def setUp(self):
        self.branch_a = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
        self.branch_b = Branch.objects.create(
            name='Branch B', code='BR-B', address='456 Side St'
        )

        self.super_admin = User.objects.create_user(
            username='superadmin',
            email='super@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.SUPER_ADMIN,
        )
        self.staff_a = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff_a.branches.add(self.branch_a)
        self.staff_b = User.objects.create_user(
            username='staff_b',
            email='staff_b@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff_b.branches.add(self.branch_b)

        self.medicine = Medicine.objects.create(
            name='Paracetamol 500mg',
            sku='MED-PARA-500',
            category='Analgesic',
            price=Decimal('5.00'),
        )
        self.batch_a = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch_a,
            batch_number='A-001',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
        )
        self.batch_b = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch_b,
            batch_number='B-001',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
        )

        self.invoice_b, _ = create_sale_invoice(
            branch=self.branch_b,
            sold_by=self.staff_b,
            items_data=[{'medicine': self.medicine, 'quantity': 1}],
        )

    def test_staff_cannot_retrieve_another_branch_invoice(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.get(reverse('sale-invoice-detail', args=[self.invoice_b.id]))
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

        list_res = self.client.get(reverse('sale-invoice-list'))
        self.assertEqual(list_res.data['count'], 0)

    def test_branch_admin_cannot_retrieve_another_branch_batch(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.get(
            reverse('medicine-batch-detail', args=[self.batch_b.id])
        )
        self.assertEqual(res.status_code, status.HTTP_404_NOT_FOUND)

    def test_super_admin_can_access_all_branches(self):
        self.client.force_authenticate(user=self.super_admin)
        invoice_res = self.client.get(
            reverse('sale-invoice-detail', args=[self.invoice_b.id])
        )
        self.assertEqual(invoice_res.status_code, status.HTTP_200_OK)

        batch_res = self.client.get(
            reverse('medicine-batch-detail', args=[self.batch_b.id])
        )
        self.assertEqual(batch_res.status_code, status.HTTP_200_OK)


@override_settings(CACHES=LOCMEM_CACHES)
class RateLimitTests(APITestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
        self.staff = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff.branches.add(self.branch)
        self.medicine = Medicine.objects.create(
            name='Paracetamol 500mg',
            sku='MED-PARA-500',
            category='Analgesic',
            price=Decimal('5.00'),
        )
        self.batch = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch,
            batch_number='A-001',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=50,
        )
        caches['default'].clear()

    def test_login_rate_limit_is_enforced(self):
        payload = {'username': 'staff_a', 'password': 'StrongPassword123!'}
        for _ in range(5):
            res = self.client.post(reverse('auth-login'), payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_200_OK)

        throttled = self.client.post(reverse('auth-login'), payload, format='json')
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_billing_rate_limit_is_configurable(self):
        rates = {**SimpleRateThrottle.THROTTLE_RATES, 'billing': '1/min'}
        with mock.patch.object(SimpleRateThrottle, 'THROTTLE_RATES', rates):
            caches['default'].clear()
            self.client.force_authenticate(user=self.staff)
            payload = {
                'branch': self.branch.id,
                'items': [{'medicine': self.medicine.id, 'quantity': 1}],
            }
            first = self.client.post(reverse('sale-invoice-list'), payload, format='json')
            self.assertEqual(first.status_code, status.HTTP_201_CREATED)

            second = self.client.post(reverse('sale-invoice-list'), payload, format='json')
            self.assertEqual(second.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_authenticated_rate_limit_is_configurable(self):
        rates = {**SimpleRateThrottle.THROTTLE_RATES, 'user': '2/min'}
        with mock.patch.object(SimpleRateThrottle, 'THROTTLE_RATES', rates):
            caches['default'].clear()
            self.client.force_authenticate(user=self.staff)
            for _ in range(2):
                res = self.client.get(reverse('branch-list'))
                self.assertEqual(res.status_code, status.HTTP_200_OK)

            throttled = self.client.get(reverse('branch-list'))
            self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_password_reset_rate_limit_is_enforced(self):
        for _ in range(3):
            res = self.client.post(
                reverse('auth-password-reset'),
                {'email': 'unknown@pharmacy.test'},
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)

        throttled = self.client.post(
            reverse('auth-password-reset'),
            {'email': 'unknown@pharmacy.test'},
            format='json',
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)


@override_settings(
    CACHES=LOCMEM_CACHES,
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
)
class PasswordResetTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        caches['default'].clear()
        mail.outbox = []

    def test_password_reset_request_does_not_reveal_account_existence(self):
        res = self.client.post(
            reverse('auth-password-reset'),
            {'email': 'missing@pharmacy.test'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 0)

    def test_password_reset_request_and_confirm_flow(self):
        res = self.client.post(
            reverse('auth-password-reset'),
            {'email': self.user.email},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(mail.outbox), 1)

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)
        confirm = self.client.post(
            reverse('auth-password-reset-confirm'),
            {
                'uid': uid,
                'token': token,
                'new_password': 'NewStrongPassword123!',
            },
            format='json',
        )
        self.assertEqual(confirm.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('NewStrongPassword123!'))

    def test_invalid_reset_token_is_rejected(self):
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        res = self.client.post(
            reverse('auth-password-reset-confirm'),
            {'uid': uid, 'token': 'invalid-token', 'new_password': 'NewStrongPassword123!'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
