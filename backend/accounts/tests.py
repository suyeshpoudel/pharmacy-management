from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from branches.models import Branch

User = get_user_model()


class AuthAndRBACTests(APITestCase):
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
        self.branch_admin = User.objects.create_user(
            username='branchadmin_a',
            email='admin_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.BRANCH_ADMIN,
        )
        self.branch_admin.branches.add(self.branch_a)

        self.staff = User.objects.create_user(
            username='staff_a',
            email='staff_a@pharmacy.test',
            password='StrongPassword123!',
            role=User.Role.STAFF,
        )
        self.staff.branches.add(self.branch_a)

    def test_login_refresh_me_and_logout(self):
        login_res = self.client.post(
            reverse('auth-login'),
            {'username': 'staff_a', 'password': 'StrongPassword123!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        self.assertIn('access', login_res.data)
        self.assertIn('refresh', login_res.data)
        self.assertEqual(login_res.data['user']['role'], User.Role.STAFF)

        access = login_res.data['access']
        refresh = login_res.data['refresh']

        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        me_res = self.client.get(reverse('auth-me'))
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertEqual(me_res.data['username'], 'staff_a')
        self.assertEqual(me_res.data['branch_ids'], [self.branch_a.id])

        refresh_res = self.client.post(
            reverse('auth-refresh'),
            {'refresh': refresh},
            format='json',
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        new_refresh = refresh_res.data['refresh']

        logout_res = self.client.post(
            reverse('auth-logout'),
            {'refresh': new_refresh},
            format='json',
        )
        self.assertEqual(logout_res.status_code, status.HTTP_205_RESET_CONTENT)

    def test_unauthenticated_access_rejected(self):
        res = self.client.get(reverse('auth-me'))
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_staff_cannot_access_user_management(self):
        self.client.force_authenticate(user=self.staff)
        res = self.client.get(reverse('user-list'))
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_branch_admin_can_create_staff_only_in_own_branch(self):
        self.client.force_authenticate(user=self.branch_admin)

        # Allowed: Staff in branch_a
        ok_res = self.client.post(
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
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)

        # Forbidden by validation: creating Branch Admin
        bad_role_res = self.client.post(
            reverse('user-list'),
            {
                'username': 'bad_admin',
                'email': 'bad_admin@pharmacy.test',
                'password': 'StrongPassword123!',
                'role': User.Role.BRANCH_ADMIN,
                'branch_ids': [self.branch_a.id],
            },
            format='json',
        )
        self.assertEqual(bad_role_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Forbidden by validation: assigning unauthorized branch_b
        bad_branch_res = self.client.post(
            reverse('user-list'),
            {
                'username': 'bad_staff',
                'email': 'bad_staff@pharmacy.test',
                'password': 'StrongPassword123!',
                'role': User.Role.STAFF,
                'branch_ids': [self.branch_b.id],
            },
            format='json',
        )
        self.assertEqual(bad_branch_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_super_admin_can_assign_branches(self):
        self.client.force_authenticate(user=self.super_admin)
        res = self.client.post(
            reverse('user-assign-branches', args=[self.staff.id]),
            {'branch_ids': [self.branch_a.id, self.branch_b.id]},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertCountEqual(res.data['branch_ids'], [self.branch_a.id, self.branch_b.id])
