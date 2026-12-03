from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from branches.models import Branch

User = get_user_model()


class BranchManagementTests(APITestCase):
    def setUp(self):
        self.branch_a = Branch.objects.create(
            name='Central Pharmacy', code='CENT', address='100 Center Ave'
        )
        self.branch_b = Branch.objects.create(
            name='West Pharmacy', code='WEST', address='200 West Blvd'
        )

        self.super_admin = User.objects.create_user(
            username='superadmin',
            email='super@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.SUPER_ADMIN,
        )
        self.branch_admin = User.objects.create_user(
            username='admin_cent',
            email='admin_cent@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.branch_admin.branches.add(self.branch_a)

    def test_super_admin_can_manage_all_branches(self):
        self.client.force_authenticate(user=self.super_admin)

        list_res = self.client.get(reverse('branch-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['count'], 2)

        create_res = self.client.post(
            reverse('branch-list'),
            {'name': 'East Pharmacy', 'code': 'EAST', 'address': '300 East Rd'},
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)

    def test_branch_admin_only_sees_authorized_branches_and_cannot_create(self):
        self.client.force_authenticate(user=self.branch_admin)

        list_res = self.client.get(reverse('branch-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['count'], 1)
        self.assertEqual(list_res.data['results'][0]['code'], 'CENT')

        other_res = self.client.get(reverse('branch-detail', args=[self.branch_b.id]))
        self.assertEqual(other_res.status_code, status.HTTP_404_NOT_FOUND)

        create_res = self.client.post(
            reverse('branch-list'),
            {'name': 'East Pharmacy', 'code': 'EAST', 'address': '300 East Rd'},
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_403_FORBIDDEN)
