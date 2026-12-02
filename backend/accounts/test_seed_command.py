from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement
from sales.models import SaleInvoice

User = get_user_model()


class SeedDemoDataCommandTests(TestCase):
    @override_settings(DEBUG=False)
    def test_seed_command_requires_force_when_debug_is_false(self):
        with self.assertRaises(CommandError):
            call_command('seed_demo_data', verbosity=0)

    @override_settings(DEBUG=False)
    def test_seed_command_is_idempotent(self):
        password = 'TestPass123!'
        call_command(
            'seed_demo_data',
            password=password,
            force=True,
            verbosity=0,
        )

        counts = {
            'branches': Branch.objects.count(),
            'users': User.objects.count(),
            'medicines': Medicine.objects.count(),
            'batches': MedicineBatch.objects.count(),
            'invoices': SaleInvoice.objects.count(),
            'movements': StockMovement.objects.count(),
        }

        call_command(
            'seed_demo_data',
            password=password,
            force=True,
            verbosity=0,
        )

        self.assertEqual(Branch.objects.count(), counts['branches'])
        self.assertEqual(User.objects.count(), counts['users'])
        self.assertEqual(Medicine.objects.count(), counts['medicines'])
        self.assertEqual(MedicineBatch.objects.count(), counts['batches'])
        self.assertEqual(SaleInvoice.objects.count(), counts['invoices'])
        self.assertEqual(StockMovement.objects.count(), counts['movements'])

        self.assertEqual(SaleInvoice.objects.count(), 4)
        self.assertEqual(
            SaleInvoice.objects.filter(
                idempotency_key='seed-sale-main-1'
            ).count(),
            1,
        )
        self.assertEqual(
            StockMovement.objects.filter(
                reference_id='SEED-DAMAGED-1'
            ).count(),
            1,
        )
        self.assertTrue(User.objects.get(username='admin').is_super_admin)
        self.assertTrue(User.objects.get(username='staff').check_password(password))
