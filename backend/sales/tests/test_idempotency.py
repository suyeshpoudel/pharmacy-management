from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement
from inventory.services import adjust_batch_stock

from sales.models import IdempotencyRecord, SaleInvoice
from sales.services import IdempotencyConflict, create_sale_invoice

User = get_user_model()


class IdempotentBillingApiTests(APITestCase):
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
        self.admin = User.objects.create_user(
            username='admin_a',
            email='admin_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.admin.branches.add(self.branch)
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
            quantity=10,
        )

    def payload(self, quantity=1):
        return {
            'branch': self.branch.id,
            'items': [{'medicine': self.medicine.id, 'quantity': quantity}],
        }

    def sell(self, key, quantity=1):
        return self.client.post(
            reverse('sale-invoice-list'),
            self.payload(quantity),
            format='json',
            HTTP_IDEMPOTENCY_KEY=key,
        )

    def test_repeated_header_key_returns_original_invoice(self):
        self.client.force_authenticate(user=self.staff)
        first = self.sell('checkout-001', quantity=1)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        second = self.sell('checkout-001', quantity=1)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data['invoice_number'], second.data['invoice_number'])
        self.assertEqual(second['Idempotency-Replayed'], 'true')

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 9)
        self.assertEqual(SaleInvoice.objects.count(), 1)
        record = IdempotencyRecord.objects.get(key='checkout-001')
        self.assertEqual(record.status, IdempotencyRecord.Status.COMPLETED)
        self.assertEqual(record.invoice_id, SaleInvoice.objects.get().id)

    def test_mixed_batch_prices_replayed_after_a_lost_response(self):
        self.batch.quantity = 2
        self.batch.price = Decimal('1.25')
        self.batch.save(update_fields=['quantity', 'price'])
        later = MedicineBatch.objects.create(
            medicine=self.medicine, branch=self.branch, batch_number='A-002',
            expiry_date=timezone.localdate() + timedelta(days=120),
            quantity=4, price=Decimal('3.50'),
        )
        self.client.force_authenticate(user=self.staff)
        first = self.sell('mixed-price-retry', quantity=3)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(first.data['subtotal']), Decimal('6.00'))
        replay = self.sell('mixed-price-retry', quantity=3)
        self.assertEqual(replay.status_code, status.HTTP_200_OK)
        self.assertEqual(replay.data['id'], first.data['id'])
        self.batch.refresh_from_db()
        later.refresh_from_db()
        self.assertEqual((self.batch.quantity, later.quantity), (0, 3))
        self.assertEqual(SaleInvoice.objects.count(), 1)

    def test_replay_does_not_require_remaining_stock(self):
        self.client.force_authenticate(user=self.staff)
        first = self.sell('checkout-full', quantity=10)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 0)

        replay = self.sell('checkout-full', quantity=10)
        self.assertEqual(replay.status_code, status.HTTP_200_OK)
        self.assertEqual(replay.data['invoice_number'], first.data['invoice_number'])
        self.assertEqual(SaleInvoice.objects.count(), 1)

    def test_same_key_with_different_payload_is_rejected(self):
        self.client.force_authenticate(user=self.staff)
        first = self.sell('checkout-002', quantity=1)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        conflict = self.sell('checkout-002', quantity=2)
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 9)
        self.assertEqual(SaleInvoice.objects.count(), 1)

    def test_different_keys_create_independent_invoices(self):
        self.client.force_authenticate(user=self.staff)
        first = self.sell('checkout-a', quantity=2)
        second = self.sell('checkout-b', quantity=2)

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(first.data['invoice_number'], second.data['invoice_number'])

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 6)
        self.assertEqual(SaleInvoice.objects.count(), 2)

    def test_failed_request_can_be_retried_with_same_key(self):
        self.client.force_authenticate(user=self.staff)
        failed = self.sell('checkout-retry', quantity=11)
        self.assertEqual(failed.status_code, status.HTTP_400_BAD_REQUEST)

        record = IdempotencyRecord.objects.get(key='checkout-retry')
        self.assertEqual(record.status, IdempotencyRecord.Status.FAILED)
        self.assertTrue(record.error_detail)

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 10)
        self.assertEqual(SaleInvoice.objects.count(), 0)
        self.assertEqual(
            StockMovement.objects.filter(movement_type=StockMovement.MovementType.SALE).count(),
            0,
        )

        adjust_batch_stock(
            batch_id=self.batch.id,
            quantity_change=5,
            movement_type=StockMovement.MovementType.RESTOCK,
            performed_by=self.admin,
            reason='Retry test restock',
        )

        retried = self.sell('checkout-retry', quantity=11)
        self.assertEqual(retried.status_code, status.HTTP_201_CREATED)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 4)
        self.assertEqual(SaleInvoice.objects.count(), 1)
        record.refresh_from_db()
        self.assertEqual(record.status, IdempotencyRecord.Status.COMPLETED)

    def test_idempotency_key_is_scoped_per_user(self):
        other_staff = User.objects.create_user(
            username='staff_b',
            email='staff_b@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        other_staff.branches.add(self.branch)

        self.client.force_authenticate(user=self.staff)
        first = self.sell('shared-key', quantity=1)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=other_staff)
        second = self.sell('shared-key', quantity=1)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(first.data['invoice_number'], second.data['invoice_number'])
        self.assertEqual(SaleInvoice.objects.count(), 2)
        self.assertEqual(IdempotencyRecord.objects.filter(key='shared-key').count(), 2)


class ConcurrentIdempotencyTests(TransactionTestCase):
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

    def _run_sale(self, key, quantity):
        close_old_connections()
        try:
            user = User.objects.get(pk=self.staff.pk)
            branch = Branch.objects.get(pk=self.branch.pk)
            medicine = Medicine.objects.get(pk=self.medicine.pk)
            invoice, created = create_sale_invoice(
                branch=branch,
                sold_by=user,
                items_data=[{'medicine': medicine, 'quantity': quantity}],
                idempotency_key=key,
            )
            return 'created' if created else 'replayed'
        except IdempotencyConflict:
            return 'conflict'
        except Exception as exc:
            return f'error:{type(exc).__name__}'
        finally:
            close_old_connections()

    def test_simultaneous_same_key_does_not_double_deduct(self):
        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(self._run_sale, 'same-key', 5),
                executor.submit(self._run_sale, 'same-key', 5),
            ]
            results = [future.result() for future in futures]

        self.assertEqual(results.count('created'), 1)
        self.assertNotIn('error:IntegrityError', results)
        self.assertEqual(SaleInvoice.objects.count(), 1)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 5)
        self.assertEqual(
            StockMovement.objects.filter(movement_type=StockMovement.MovementType.SALE).count(),
            1,
        )

    def test_simultaneous_different_keys_cannot_oversell_last_stock(self):
        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(self._run_sale, 'key-a', 10),
                executor.submit(self._run_sale, 'key-b', 10),
            ]
            results = [future.result() for future in futures]

        self.assertEqual(results.count('created'), 1)
        self.assertTrue(
            any(result.startswith('error:ValidationError') for result in results)
        )
        self.assertEqual(SaleInvoice.objects.count(), 1)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 0)
