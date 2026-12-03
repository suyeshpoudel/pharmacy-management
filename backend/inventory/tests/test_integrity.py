from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import DatabaseError, IntegrityError, close_old_connections, transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from branches.models import Branch
from sales.services import create_sale_invoice

from inventory.models import Medicine, MedicineBatch, StockMovement
from inventory.services import adjust_batch_stock, create_batch_with_stock

User = get_user_model()


class StockMovementImmutabilityTests(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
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
        self.batch = create_batch_with_stock(
            medicine=self.medicine,
            branch=self.branch,
            batch_number='A-001',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
            performed_by=self.admin,
        )
        self.movement = StockMovement.objects.get(batch=self.batch)

    def test_model_prevents_update_and_delete(self):
        self.movement.reason = 'tampered'
        with self.assertRaises(ValueError):
            self.movement.save()
        with self.assertRaises(ValueError):
            self.movement.delete()

    def test_database_trigger_blocks_queryset_update_and_delete(self):
        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                StockMovement.objects.filter(pk=self.movement.pk).update(reason='tampered')

        with self.assertRaises(DatabaseError):
            with transaction.atomic():
                StockMovement.objects.filter(pk=self.movement.pk).delete()

    def test_database_rejects_inconsistent_quantity_change(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StockMovement.objects.create(
                    branch=self.branch,
                    medicine=self.medicine,
                    batch=self.batch,
                    movement_type=StockMovement.MovementType.SALE,
                    quantity_change=-1,
                    previous_quantity=10,
                    new_quantity=8,
                    performed_by=self.admin,
                )

    def test_database_rejects_outflow_with_positive_change(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StockMovement.objects.create(
                    branch=self.branch,
                    medicine=self.medicine,
                    batch=self.batch,
                    movement_type=StockMovement.MovementType.SALE,
                    quantity_change=1,
                    previous_quantity=0,
                    new_quantity=1,
                    performed_by=self.admin,
                )

    def test_database_rejects_inflow_with_negative_change(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StockMovement.objects.create(
                    branch=self.branch,
                    medicine=self.medicine,
                    batch=self.batch,
                    movement_type=StockMovement.MovementType.RESTOCK,
                    quantity_change=-1,
                    previous_quantity=1,
                    new_quantity=0,
                    performed_by=self.admin,
                )


class StockLedgerConsistencyTests(TestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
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
        self.batch = create_batch_with_stock(
            medicine=self.medicine,
            branch=self.branch,
            batch_number='A-001',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
            performed_by=self.admin,
        )

    def test_ledger_chain_matches_inventory_and_invoice(self):
        adjust_batch_stock(
            batch_id=self.batch.id,
            quantity_change=-3,
            movement_type=StockMovement.MovementType.ADJUSTMENT_OUT,
            performed_by=self.admin,
            reason='Damaged units',
        )
        invoice, _ = create_sale_invoice(
            branch=self.branch,
            sold_by=self.admin,
            items_data=[{'medicine': self.medicine, 'quantity': 2}],
        )

        movements = list(
            StockMovement.objects.filter(batch=self.batch).order_by('id')
        )
        self.assertEqual(len(movements), 3)
        self.assertEqual(
            [(m.previous_quantity, m.quantity_change, m.new_quantity) for m in movements],
            [(0, 10, 10), (10, -3, 7), (7, -2, 5)],
        )

        sale_movement = movements[-1]
        self.assertEqual(sale_movement.movement_type, StockMovement.MovementType.SALE)
        self.assertEqual(sale_movement.reference_type, StockMovement.ReferenceType.INVOICE)
        self.assertEqual(sale_movement.reference_id, invoice.invoice_number)

        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 5)

    def test_damaged_and_expired_require_reason_via_service(self):
        with self.assertRaises(ValidationError):
            adjust_batch_stock(
                batch_id=self.batch.id,
                quantity_change=-1,
                movement_type=StockMovement.MovementType.DAMAGED,
                performed_by=self.admin,
                reason='',
            )


class ConcurrentStockAdjustmentTests(TransactionTestCase):
    def setUp(self):
        self.branch = Branch.objects.create(
            name='Concurrent Branch', code='CONC', address='789 Parallel Rd'
        )
        self.admin = User.objects.create_user(
            username='conc_admin',
            email='conc@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.admin.branches.add(self.branch)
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
            quantity=5,
        )

    def test_simultaneous_adjustments_cannot_make_stock_negative(self):
        def attempt_adjustment():
            close_old_connections()
            try:
                admin = User.objects.get(pk=self.admin.pk)
                adjust_batch_stock(
                    batch_id=self.batch.id,
                    quantity_change=-4,
                    movement_type=StockMovement.MovementType.ADJUSTMENT_OUT,
                    performed_by=admin,
                    reason='Concurrent adjustment',
                )
                return 'success'
            except ValidationError:
                return 'insufficient'
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(attempt_adjustment),
                executor.submit(attempt_adjustment),
            ]
            results = [future.result() for future in futures]

        self.assertEqual(results.count('success'), 1)
        self.assertEqual(results.count('insufficient'), 1)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 1)
