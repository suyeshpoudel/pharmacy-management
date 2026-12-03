from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from audit.models import AuditLog
from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement

from sales.models import SaleInvoice, SaleItem
from sales.services import create_sale_invoice

User = get_user_model()


class SaleTransactionIntegrityTests(TestCase):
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
            quantity=10,
        )

    def test_failed_sale_item_creation_rolls_back_invoice_stock_and_ledger(self):
        original_create = SaleItem.objects.create
        calls = {'count': 0}

        medicine_2 = Medicine.objects.create(
            name='Ibuprofen 400mg',
            sku='MED-IBU-400',
            category='Analgesic',
            price=Decimal('8.00'),
        )
        batch_2 = MedicineBatch.objects.create(
            medicine=medicine_2,
            branch=self.branch,
            batch_number='A-002',
            expiry_date=timezone.localdate() + timedelta(days=90),
            quantity=10,
        )

        def flaky_create(*args, **kwargs):
            calls['count'] += 1
            if calls['count'] == 2:
                raise IntegrityError('simulated item failure')
            return original_create(*args, **kwargs)

        with mock.patch(
            'sales.services.SaleItem.objects.create',
            side_effect=flaky_create,
        ):
            with self.assertRaises(IntegrityError):
                create_sale_invoice(
                    branch=self.branch,
                    sold_by=self.staff,
                    items_data=[
                        {'medicine': self.medicine, 'quantity': 2},
                        {'medicine': medicine_2, 'quantity': 2},
                    ],
                )

        self.assertEqual(SaleInvoice.objects.count(), 0)
        self.assertEqual(SaleItem.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.assertFalse(AuditLog.objects.filter(action=AuditLog.Action.SALE).exists())
        self.batch.refresh_from_db()
        batch_2.refresh_from_db()
        self.assertEqual(self.batch.quantity, 10)
        self.assertEqual(batch_2.quantity, 10)

    def test_audit_failure_rolls_back_the_whole_sale(self):
        with mock.patch(
            'sales.services.record_audit',
            side_effect=RuntimeError('audit store unavailable'),
        ):
            with self.assertRaises(RuntimeError):
                create_sale_invoice(
                    branch=self.branch,
                    sold_by=self.staff,
                    items_data=[{'medicine': self.medicine, 'quantity': 2}],
                )

        self.assertEqual(SaleInvoice.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 10)

    def test_duplicate_line_items_for_same_batch_cannot_overallocate(self):
        with self.assertRaises(ValidationError):
            create_sale_invoice(
                branch=self.branch,
                sold_by=self.staff,
                items_data=[
                    {'medicine': self.medicine, 'batch': self.batch, 'quantity': 6},
                    {'medicine': self.medicine, 'batch': self.batch, 'quantity': 6},
                ],
            )

        self.assertEqual(SaleInvoice.objects.count(), 0)
        self.assertEqual(StockMovement.objects.count(), 0)
        self.batch.refresh_from_db()
        self.assertEqual(self.batch.quantity, 10)
