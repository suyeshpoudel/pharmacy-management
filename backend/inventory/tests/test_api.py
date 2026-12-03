from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from branches.models import Branch

from inventory.models import Medicine, MedicineBatch, StockMovement

User = get_user_model()


class MedicineAndInventoryTests(APITestCase):
    def setUp(self):
        self.branch_a = Branch.objects.create(
            name='Branch A', code='BR-A', address='123 Main St'
        )
        self.branch_b = Branch.objects.create(
            name='Branch B', code='BR-B', address='456 Side St'
        )

        self.admin_a = User.objects.create_user(
            username='admin_a',
            email='admin_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.admin_a.branches.add(self.branch_a)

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
        self.future_date = timezone.localdate() + timedelta(days=180)

    def test_create_batch_records_stock_movement(self):
        self.client.force_authenticate(user=self.admin_a)
        res = self.client.post(
            reverse('medicine-batch-list'),
            {
                'medicine': self.medicine.id,
                'branch': self.branch_a.id,
                'batch_number': 'BATCH-001',
                'expiry_date': self.future_date.isoformat(),
                'quantity': 50,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['quantity'], 50)

        movements = StockMovement.objects.filter(batch_id=res.data['id'])
        self.assertEqual(movements.count(), 1)
        self.assertEqual(movements.first().movement_type, StockMovement.MovementType.RESTOCK)
        self.assertEqual(movements.first().quantity_change, 50)

    def test_branch_isolation_on_inventory(self):
        batch_b = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch_b,
            batch_number='BATCH-B1',
            expiry_date=self.future_date,
            quantity=30,
        )
        self.client.force_authenticate(user=self.admin_a)

        # Cannot list or retrieve Branch B batch
        list_res = self.client.get(reverse('medicine-batch-list'))
        self.assertEqual(list_res.data['count'], 0)

        detail_res = self.client.get(reverse('medicine-batch-detail', args=[batch_b.id]))
        self.assertEqual(detail_res.status_code, status.HTTP_404_NOT_FOUND)

        # Cannot create batch in Branch B
        create_res = self.client.post(
            reverse('medicine-batch-list'),
            {
                'medicine': self.medicine.id,
                'branch': self.branch_b.id,
                'batch_number': 'BATCH-B2',
                'expiry_date': self.future_date.isoformat(),
                'quantity': 10,
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_staff_cannot_modify_stock(self):
        batch = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch_a,
            batch_number='BATCH-A1',
            expiry_date=self.future_date,
            quantity=20,
        )
        self.client.force_authenticate(user=self.staff_a)

        res = self.client.post(
            reverse('medicine-batch-adjust-stock', args=[batch.id]),
            {'movement_type': 'RESTOCK', 'quantity': 10, 'reason': 'Unauthorized'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_prevent_negative_stock_api_and_db_constraint(self):
        batch = MedicineBatch.objects.create(
            medicine=self.medicine,
            branch=self.branch_a,
            batch_number='BATCH-A2',
            expiry_date=self.future_date,
            quantity=5,
        )
        self.client.force_authenticate(user=self.admin_a)

        res = self.client.post(
            reverse('medicine-batch-adjust-stock', args=[batch.id]),
            {'movement_type': 'ADJUSTMENT_OUT', 'quantity': 10, 'reason': 'Damaged'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        batch.refresh_from_db()
        self.assertEqual(batch.quantity, 5)

        # Verify PostgreSQL CHECK constraint also blocks negative quantity
        with self.assertRaises(IntegrityError):
            MedicineBatch.objects.filter(pk=batch.pk).update(quantity=-1)
