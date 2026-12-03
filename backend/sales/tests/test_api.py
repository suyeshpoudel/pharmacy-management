from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement

from sales.models import SaleInvoice, SaleItem
from sales.services import create_sale_invoice

User = get_user_model()


class BillingAndSalesTests(APITestCase):
    def setUp(self):
        self.branch_a = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
        self.branch_b = Branch.objects.create(
            name='Branch B', code='BR-B', address='456 Side St'
        )

        self.staff_a = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff_a.branches.add(self.branch_a)

        self.med1 = Medicine.objects.create(
            name='Amoxicillin 250mg',
            sku='MED-AMOX-250',
            category='Antibiotic',
            price=Decimal('12.50'),
        )
        self.med2 = Medicine.objects.create(
            name='Ibuprofen 400mg',
            sku='MED-IBU-400',
            category='Analgesic',
            price=Decimal('8.00'),
        )

        today = timezone.localdate()
        # Expired batch (must be skipped by FEFO)
        self.expired_batch = MedicineBatch.objects.create(
            medicine=self.med1,
            branch=self.branch_a,
            batch_number='AMOX-EXP',
            expiry_date=today - timedelta(days=5),
            quantity=100,
        )
        # Earlier expiry batch
        self.batch1_early = MedicineBatch.objects.create(
            medicine=self.med1,
            branch=self.branch_a,
            batch_number='AMOX-01',
            expiry_date=today + timedelta(days=30),
            quantity=4,
        )
        # Later expiry batch
        self.batch1_late = MedicineBatch.objects.create(
            medicine=self.med1,
            branch=self.branch_a,
            batch_number='AMOX-02',
            expiry_date=today + timedelta(days=120),
            quantity=10,
        )
        self.batch2 = MedicineBatch.objects.create(
            medicine=self.med2,
            branch=self.branch_a,
            batch_number='IBU-01',
            expiry_date=today + timedelta(days=90),
            quantity=5,
        )

    def test_multi_item_sale_fefo_deduction_and_totals(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.post(
            reverse('sale-invoice-list'),
            {
                'branch': self.branch_a.id,
                'customer_name': 'Jane Doe',
                'discount_amount': '5.00',
                'items': [
                    {'medicine': self.med1.id, 'quantity': 6},
                    {'medicine': self.med2.id, 'quantity': 2},
                ],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        # Subtotal: 6 * 12.50 + 2 * 8.00 = 75.00 + 16.00 = 91.00
        self.assertEqual(Decimal(res.data['subtotal']), Decimal('91.00'))
        self.assertEqual(Decimal(res.data['total_amount']), Decimal('86.00'))

        # Verify FEFO skipped expired batch, emptied early batch, took 2 from late batch
        self.expired_batch.refresh_from_db()
        self.batch1_early.refresh_from_db()
        self.batch1_late.refresh_from_db()
        self.batch2.refresh_from_db()

        self.assertEqual(self.expired_batch.quantity, 100)
        self.assertEqual(self.batch1_early.quantity, 0)
        self.assertEqual(self.batch1_late.quantity, 8)
        self.assertEqual(self.batch2.quantity, 3)

        # Verify stock movements logged
        self.assertEqual(
            StockMovement.objects.filter(
                movement_type=StockMovement.MovementType.SALE,
                reference_id=res.data['invoice_number'],
            ).count(),
            3,
        )

    def test_transaction_rollback_on_partial_failure(self):
        self.client.force_authenticate(user=self.staff_a)
        # med1 has 14 non-expired units, med2 only has 5 units (requesting 10)
        res = self.client.post(
            reverse('sale-invoice-list'),
            {
                'branch': self.branch_a.id,
                'items': [
                    {'medicine': self.med1.id, 'quantity': 5},
                    {'medicine': self.med2.id, 'quantity': 10},
                ],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        # Nothing should be persisted or deducted
        self.assertEqual(SaleInvoice.objects.count(), 0)
        self.assertEqual(SaleItem.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.batch1_early.refresh_from_db()
        self.batch1_late.refresh_from_db()
        self.batch2.refresh_from_db()
        self.assertEqual(self.batch1_early.quantity, 4)
        self.assertEqual(self.batch1_late.quantity, 10)
        self.assertEqual(self.batch2.quantity, 5)

    def test_idempotency_prevents_duplicate_stock_deduction(self):
        self.client.force_authenticate(user=self.staff_a)
        payload = {
            'branch': self.branch_a.id,
            'idempotency_key': 'checkout-req-12345',
            'items': [{'medicine': self.med2.id, 'quantity': 2}],
        }

        first_res = self.client.post(reverse('sale-invoice-list'), payload, format='json')
        self.assertEqual(first_res.status_code, status.HTTP_201_CREATED)

        second_res = self.client.post(reverse('sale-invoice-list'), payload, format='json')
        self.assertEqual(second_res.status_code, status.HTTP_200_OK)
        self.assertEqual(first_res.data['invoice_number'], second_res.data['invoice_number'])

        self.batch2.refresh_from_db()
        self.assertEqual(self.batch2.quantity, 3)
        self.assertEqual(SaleInvoice.objects.count(), 1)

    def test_cannot_sell_in_unauthorized_branch(self):
        self.client.force_authenticate(user=self.staff_a)
        res = self.client.post(
            reverse('sale-invoice-list'),
            {
                'branch': self.branch_b.id,
                'items': [{'medicine': self.med2.id, 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)


class ConcurrentSalesTransactionTests(TransactionTestCase):
    """Verify PostgreSQL row-level locking prevents overselling under concurrency."""

    def setUp(self):
        self.branch = Branch.objects.create(
            name='Concurrent Branch', code='CONC', address='789 Parallel Rd'
        )
        self.staff = User.objects.create_user(
            username='conc_staff',
            email='conc@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff.branches.add(self.branch)
        self.medicine = Medicine.objects.create(
            name='Cetirizine 10mg',
            sku='MED-CET-10',
            category='Antihistamine',
            price=Decimal('4.00'),
        )
        self.batch = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch,
            batch_number='CET-01',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
        )

    def test_simultaneous_sales_cannot_oversell(self):
        def attempt_sale():
            close_old_connections()
            try:
                create_sale_invoice(
                    branch=self.branch,
                    sold_by=self.staff,
                    items_data=[{'medicine': self.medicine, 'quantity': 7}],
                )
                return 'success'
            except Exception as exc:
                return f'error:{type(exc).__name__}'
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [executor.submit(attempt_sale), executor.submit(attempt_sale)]
            results = [f.result() for f in futures]

        self.assertEqual(results.count('success'), 1)
        self.assertEqual(len([r for r in results if r.startswith('error:')]), 1)

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 3)
        self.assertEqual(SaleInvoice.objects.count(), 1)
