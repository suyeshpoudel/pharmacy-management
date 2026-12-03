from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement

from audit.models import AuditLog

User = get_user_model()


class AuditLoggingTests(APITestCase):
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
        self.admin_a = User.objects.create_user(
            username='admin_a',
            email='admin_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.admin_a.branches.add(self.branch_a)
        self.admin_b = User.objects.create_user(
            username='admin_b',
            email='admin_b@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.admin_b.branches.add(self.branch_b)
        self.staff_a = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff_a.branches.add(self.branch_a)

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

    def adjust(self, batch, admin, quantity=2, reason='Damaged units'):
        self.client.force_authenticate(user=admin)
        return self.client.post(
            reverse('medicine-batch-adjust-stock', args=[batch.id]),
            {
                'movement_type': 'ADJUSTMENT_OUT',
                'quantity': quantity,
                'reason': reason,
            },
            format='json',
        )

    def test_stock_adjustment_audit_has_actor_branch_and_quantities(self):
        res = self.adjust(self.batch_a, self.admin_a)
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        audit = AuditLog.objects.filter(
            action=AuditLog.Action.STOCK_ADJUSTMENT
        ).latest('id')
        self.assertEqual(audit.actor, self.admin_a)
        self.assertEqual(audit.actor_username, 'admin_a')
        self.assertEqual(audit.branch, self.branch_a)
        self.assertEqual(audit.before, {'quantity': 10})
        self.assertEqual(audit.after, {'quantity': 8})
        self.assertEqual(audit.reason, 'Damaged units')

        movement = StockMovement.objects.filter(
            batch=self.batch_a,
            movement_type=StockMovement.MovementType.ADJUSTMENT_OUT,
        ).get()
        self.assertEqual(movement.previous_quantity, 10)
        self.assertEqual(movement.new_quantity, 8)
        self.assertEqual(movement.performed_by, self.admin_a)

    def test_sale_audit_and_stock_movement_are_consistent(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.post(
            reverse('sale-invoice-list'),
            {
                'branch': self.branch_a.id,
                'items': [{'medicine': self.medicine.id, 'quantity': 3}],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        audit = AuditLog.objects.filter(action=AuditLog.Action.SALE).latest('id')
        self.assertEqual(audit.actor, self.staff_a)
        self.assertEqual(audit.branch, self.branch_a)
        self.assertEqual(audit.after['invoice_number'], res.data['invoice_number'])

        movement = StockMovement.objects.filter(
            batch=self.batch_a,
            movement_type=StockMovement.MovementType.SALE,
        ).get()
        self.assertEqual(movement.previous_quantity, 10)
        self.assertEqual(movement.new_quantity, 7)
        self.assertEqual(movement.reference_id, res.data['invoice_number'])
        self.assertEqual(movement.reference_type, StockMovement.ReferenceType.INVOICE)

    def test_failed_sale_leaves_no_audit_or_movement(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.post(
            reverse('sale-invoice-list'),
            {
                'branch': self.branch_a.id,
                'items': [{'medicine': self.medicine.id, 'quantity': 99}],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertFalse(AuditLog.objects.filter(action=AuditLog.Action.SALE).exists())
        self.assertFalse(
            StockMovement.objects.filter(
                movement_type=StockMovement.MovementType.SALE
            ).exists()
        )

    def test_user_create_audit_never_contains_password(self):
        self.client.force_authenticate(user=self.super_admin)
        res = self.client.post(
            reverse('user-list'),
            {
                'username': 'new_staff',
                'email': 'new_staff@pharmacy.test',
                'password': 'StrongPassword123!',
                'role': User.Role.STAFF,
                'branch_ids': [self.branch_a.id],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        audit = AuditLog.objects.filter(
            action=AuditLog.Action.CREATE,
            model_name='accounts.User',
        ).latest('id')
        self.assertEqual(audit.actor, self.super_admin)
        self.assertIsNone(audit.before)
        self.assertNotIn('password', audit.after)
        self.assertEqual(audit.after['username'], 'new_staff')

    def test_audit_api_is_branch_scoped(self):
        self.adjust(self.batch_a, self.admin_a)
        self.adjust(self.batch_b, self.admin_b)

        self.client.force_authenticate(user=self.admin_a)
        scoped = self.client.get(reverse('audit-log-list'))
        self.assertEqual(scoped.status_code, status.HTTP_200_OK)
        self.assertEqual(scoped.data['count'], 1)
        self.assertEqual(scoped.data['results'][0]['branch'], self.branch_a.id)

        self.client.force_authenticate(user=self.super_admin)
        all_logs = self.client.get(reverse('audit-log-list'))
        self.assertEqual(all_logs.status_code, status.HTTP_200_OK)
        self.assertEqual(all_logs.data['count'], 2)
