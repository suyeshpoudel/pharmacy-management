import os
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch, StockMovement
from inventory.services import adjust_batch_stock, create_batch_with_stock
from sales.models import SaleInvoice
from sales.services import create_sale_invoice

DEFAULT_DEMO_PASSWORD = 'Pharmacy@12345'

MEDICINES = (
    ('PARA-500', 'Paracetamol 500mg', 'Painkiller', 'MediCore', Decimal('2.50'), 120),
    ('AMOX-250', 'Amoxicillin 250mg', 'Antibiotic', 'Nova Labs', Decimal('8.00'), 90),
    ('CET-10', 'Cetirizine 10mg', 'Antihistamine', 'MediCore', Decimal('3.25'), 80),
    ('OME-20', 'Omeprazole 20mg', 'Gastro', 'Nova Labs', Decimal('6.75'), 70),
    ('MET-500', 'Metformin 500mg', 'Diabetes', 'CareGen', Decimal('4.50'), 100),
    ('IBU-400', 'Ibuprofen 400mg', 'Painkiller', 'MediCore', Decimal('3.00'), 60),
    ('SAL-INH', 'Salbutamol Inhaler', 'Respiratory', 'AeroHealth', Decimal('12.00'), 40),
    ('VITC-500', 'Vitamin C 500mg', 'Supplement', 'CareGen', Decimal('5.50'), 100),
)

BRANCHES = {
    'main': {
        'name': 'Main Branch',
        'code': 'MAIN',
        'address': 'Kathmandu Durbar Marg, Kathmandu',
        'phone': '+977-1-4000001',
        'email': 'main@pharmacy.local',
    },
    'lakeside': {
        'name': 'Lakeside Branch',
        'code': 'LAKESIDE',
        'address': 'Lakeside Road, Pokhara',
        'phone': '+977-61-400002',
        'email': 'lakeside@pharmacy.local',
    },
}

USERS = (
    {
        'key': 'admin',
        'username': 'admin',
        'email': 'admin@pharmacy.local',
        'first_name': 'System',
        'last_name': 'Admin',
        'role': 'SUPER_ADMIN',
        'branches': ('main', 'lakeside'),
        'is_staff': True,
        'is_superuser': True,
    },
    {
        'key': 'main_admin',
        'username': 'main_admin',
        'email': 'main.admin@pharmacy.local',
        'first_name': 'Main',
        'last_name': 'Admin',
        'role': 'BRANCH_ADMIN',
        'branches': ('main',),
        'is_staff': False,
        'is_superuser': False,
    },
    {
        'key': 'lakeside_admin',
        'username': 'lakeside_admin',
        'email': 'lakeside.admin@pharmacy.local',
        'first_name': 'Lakeside',
        'last_name': 'Admin',
        'role': 'BRANCH_ADMIN',
        'branches': ('lakeside',),
        'is_staff': False,
        'is_superuser': False,
    },
    {
        'key': 'staff',
        'username': 'staff',
        'email': 'staff@pharmacy.local',
        'first_name': 'Front',
        'last_name': 'Desk',
        'role': 'STAFF',
        'branches': ('main',),
        'is_staff': False,
        'is_superuser': False,
    },
)

SALES = (
    {
        'key': 'seed-sale-main-1',
        'branch': 'main',
        'sold_by': 'staff',
        'customer_name': 'Aarav Sharma',
        'customer_phone': '9800000001',
        'discount': Decimal('1.00'),
        'items': (('PARA-500', 2), ('CET-10', 1)),
    },
    {
        'key': 'seed-sale-main-2',
        'branch': 'main',
        'sold_by': 'staff',
        'customer_name': 'Nisha Karki',
        'customer_phone': '9800000002',
        'discount': Decimal('0.00'),
        'items': (('AMOX-250', 1), ('OME-20', 2)),
    },
    {
        'key': 'seed-sale-lakeside-1',
        'branch': 'lakeside',
        'sold_by': 'lakeside_admin',
        'customer_name': 'Bikash Gurung',
        'customer_phone': '9800000003',
        'discount': Decimal('2.00'),
        'items': (('MET-500', 2), ('IBU-400', 1)),
    },
    {
        'key': 'seed-sale-main-3',
        'branch': 'main',
        'sold_by': 'main_admin',
        'customer_name': 'Sita Thapa',
        'customer_phone': '9800000004',
        'discount': Decimal('0.00'),
        'items': (('SAL-INH', 1), ('VITC-500', 2)),
    },
)


class Command(BaseCommand):
    """Create deterministic demo branches, users, stock, ledger entries, and sales."""

    help = (
        'Seed demo pharmacy data. The command is idempotent and safe to re-run; '
        'it resets the demo user passwords.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--password',
            default=os.getenv('SEED_DEMO_PASSWORD', DEFAULT_DEMO_PASSWORD),
            help='Password assigned to all seeded demo users.',
        )
        parser.add_argument(
            '--force',
            action='store_true',
            help='Allow seeding when DEBUG=False.',
        )

    def handle(self, *args, **options):
        password = options['password']
        if len(password) < 8:
            raise CommandError('The demo password must be at least 8 characters.')

        if not settings.DEBUG and not options['force']:
            raise CommandError(
                'Refusing to seed demo data when DEBUG=False. Re-run with --force.'
            )

        with transaction.atomic():
            branches = self._seed_branches()
            users = self._seed_users(branches, password)
            medicines = self._seed_medicines()
            batches = self._seed_batches(branches, users, medicines)
            self._seed_adjustments(batches, users)
            self._seed_sales(branches, users, medicines)

        if options['verbosity'] > 0:
            self.stdout.write(self.style.SUCCESS('Demo data seeded successfully.'))
            self.stdout.write(f'  Branches: {Branch.objects.count()}')
            self.stdout.write(f'  Users: {get_user_model().objects.count()}')
            self.stdout.write(f'  Medicines: {Medicine.objects.count()}')
            self.stdout.write(f'  Batches: {MedicineBatch.objects.count()}')
            self.stdout.write(f'  Sales: {SaleInvoice.objects.count()}')
            self.stdout.write(
                f'  Stock movements: {StockMovement.objects.count()}'
            )
            self.stdout.write('')
            self.stdout.write(f'  Demo password: {password}')
            self.stdout.write('  Demo users:')
            for username in ('admin', 'main_admin', 'lakeside_admin', 'staff'):
                self.stdout.write(f'    - {username}')

    def _seed_branches(self):
        branches = {}
        for key, data in BRANCHES.items():
            branch, _ = Branch.objects.update_or_create(
                code=data['code'],
                defaults={
                    'name': data['name'],
                    'address': data['address'],
                    'phone': data['phone'],
                    'email': data['email'],
                    'is_active': True,
                },
            )
            branches[key] = branch
        return branches

    def _seed_users(self, branches, password):
        user_model = get_user_model()
        users = {}
        for data in USERS:
            user, _ = user_model.objects.update_or_create(
                username=data['username'],
                defaults={
                    'email': data['email'],
                    'first_name': data['first_name'],
                    'last_name': data['last_name'],
                    'role': data['role'],
                    'is_active': True,
                    'is_staff': data['is_staff'],
                    'is_superuser': data['is_superuser'],
                },
            )
            user.set_password(password)
            user.save(update_fields=['password'])
            user.branches.set([branches[key] for key in data['branches']])
            users[data['key']] = user
        return users

    def _seed_medicines(self):
        medicines = {}
        for sku, name, category, manufacturer, price, _ in MEDICINES:
            medicine, _ = Medicine.objects.update_or_create(
                sku=sku,
                defaults={
                    'name': name,
                    'category': category,
                    'manufacturer': manufacturer,
                    'description': f'Demo catalog item for {name}.',
                    'price': price,
                    'is_active': True,
                },
            )
            medicines[sku] = medicine
        return medicines

    def _seed_batches(self, branches, users, medicines):
        batches = {}
        for sku, _, _, _, _, quantity in MEDICINES:
            batches.update(
                self._seed_batch(
                    key=f'main_{sku}_a',
                    medicine=medicines[sku],
                    branch=branches['main'],
                    performed_by=users['main_admin'],
                    batch_number=f'MAIN-{sku}-A',
                    days_to_expiry=540,
                    quantity=quantity,
                )
            )
            batches.update(
                self._seed_batch(
                    key=f'lakeside_{sku}_a',
                    medicine=medicines[sku],
                    branch=branches['lakeside'],
                    performed_by=users['lakeside_admin'],
                    batch_number=f'LAKE-{sku}-A',
                    days_to_expiry=480,
                    quantity=max(40, quantity // 2),
                )
            )

        extra_batches = (
            {
                'key': 'main_para_b',
                'sku': 'PARA-500',
                'branch': 'main',
                'batch_number': 'MAIN-PARA-500-B',
                'days_to_expiry': 30,
                'quantity': 6,
                'price': Decimal('2.75'),
            },
            {
                'key': 'main_cet_b',
                'sku': 'CET-10',
                'branch': 'main',
                'batch_number': 'MAIN-CET-10-B',
                'days_to_expiry': 45,
                'quantity': 8,
                'price': None,
            },
            {
                'key': 'main_sal_b',
                'sku': 'SAL-INH',
                'branch': 'main',
                'batch_number': 'MAIN-SAL-INH-B',
                'days_to_expiry': 60,
                'quantity': 5,
                'price': None,
            },
            {
                'key': 'main_vitc_exp',
                'sku': 'VITC-500',
                'branch': 'main',
                'batch_number': 'MAIN-VITC-500-EXP',
                'days_to_expiry': -10,
                'quantity': 15,
                'price': None,
            },
        )

        for data in extra_batches:
            batches.update(
                self._seed_batch(
                    key=data['key'],
                    medicine=medicines[data['sku']],
                    branch=branches[data['branch']],
                    performed_by=users[f'{data["branch"]}_admin'],
                    batch_number=data['batch_number'],
                    days_to_expiry=data['days_to_expiry'],
                    quantity=data['quantity'],
                    price=data['price'],
                )
            )
        return batches

    def _seed_batch(
        self,
        *,
        key,
        medicine,
        branch,
        performed_by,
        batch_number,
        days_to_expiry,
        quantity,
        price=None,
    ):
        batch = MedicineBatch.objects.filter(
            medicine=medicine,
            branch=branch,
            batch_number=batch_number,
        ).first()
        if batch is None:
            batch = create_batch_with_stock(
                medicine=medicine,
                branch=branch,
                batch_number=batch_number,
                expiry_date=timezone.localdate() + timedelta(days=days_to_expiry),
                quantity=quantity,
                performed_by=performed_by,
                price=price,
                reason='Seeded demo stock',
            )
        return {key: batch}

    def _seed_adjustments(self, batches, users):
        adjustments = (
            {
                'reference_id': 'SEED-DAMAGED-1',
                'batch': batches['main_PARA-500_a'],
                'quantity_change': -4,
                'movement_type': StockMovement.MovementType.DAMAGED,
                'performed_by': users['main_admin'],
                'reason': 'Demo: damaged during handling',
            },
            {
                'reference_id': 'SEED-EXPIRED-1',
                'batch': batches['main_vitc_exp'],
                'quantity_change': -2,
                'movement_type': StockMovement.MovementType.EXPIRED,
                'performed_by': users['main_admin'],
                'reason': 'Demo: expired stock removed',
            },
        )

        for data in adjustments:
            if StockMovement.objects.filter(
                reference_id=data['reference_id']
            ).exists():
                continue
            adjust_batch_stock(
                batch_id=data['batch'].id,
                quantity_change=data['quantity_change'],
                movement_type=data['movement_type'],
                performed_by=data['performed_by'],
                reason=data['reason'],
                reference_id=data['reference_id'],
            )

    def _seed_sales(self, branches, users, medicines):
        for data in SALES:
            items_data = [
                {'medicine': medicines[sku], 'quantity': quantity}
                for sku, quantity in data['items']
            ]
            create_sale_invoice(
                branch=branches[data['branch']],
                sold_by=users[data['sold_by']],
                items_data=items_data,
                customer_name=data['customer_name'],
                customer_phone=data['customer_phone'],
                discount_amount=data['discount'],
                idempotency_key=data['key'],
            )
