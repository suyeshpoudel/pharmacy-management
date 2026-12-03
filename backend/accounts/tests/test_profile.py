from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

from branches.models import Branch
from accounts.models import RoleChangeRequest

User = get_user_model()


class ProfileTests(APITestCase):
    def setUp(self):
        self.branch = Branch.objects.create(name='Main', code='MAIN', address='Main road')
        self.staff = User.objects.create_user(username='staff', email='staff@example.test', password='StrongPassword123!', role=User.Role.STAFF)
        self.staff.branches.add(self.branch)
        self.admin = User.objects.create_user(username='admin', email='admin@example.test', password='StrongPassword123!', role=User.Role.SUPER_ADMIN)
        self.client.force_authenticate(self.staff)

    def test_username_requires_password_and_cannot_change_role(self):
        url = reverse('profile-username')
        response = self.client.patch(url, {'username': 'newstaff', 'current_password': 'wrong', 'role': 'SUPER_ADMIN'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.staff.refresh_from_db()
        self.assertEqual(self.staff.username, 'staff')
        response = self.client.patch(url, {'username': 'newstaff', 'current_password': 'StrongPassword123!', 'role': 'SUPER_ADMIN'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.staff.refresh_from_db()
        self.assertEqual(self.staff.username, 'newstaff')
        self.assertEqual(self.staff.role, User.Role.STAFF)

    def test_password_requires_current_password_and_validation(self):
        token = RefreshToken.for_user(self.staff)
        url = reverse('profile-password')
        self.assertEqual(self.client.post(url, {'current_password': 'bad', 'new_password': 'SomethingStrong123!'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'current_password': 'StrongPassword123!', 'new_password': '123'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'current_password': 'StrongPassword123!', 'new_password': 'SomethingStrong123!'}, format='json').status_code, 200)
        self.staff.refresh_from_db()
        self.assertTrue(self.staff.check_password('SomethingStrong123!'))
        self.assertTrue(BlacklistedToken.objects.filter(token__jti=token['jti']).exists())

    def test_role_request_requires_super_admin_review_and_is_not_self_service(self):
        url = reverse('role-requests')
        response = self.client.post(url, {'requested_role': 'BRANCH_ADMIN', 'reason': 'Manage the branch'}, format='json')
        self.assertEqual(response.status_code, 201)
        request_id = response.data['id']
        self.staff.refresh_from_db()
        self.assertEqual(self.staff.role, User.Role.STAFF)
        self.assertEqual(self.client.post(url, {'requested_role': 'SUPER_ADMIN', 'reason': 'Another request'}, format='json').status_code, 400)
        review_url = reverse('role-request-review', args=[request_id])
        self.assertEqual(self.client.post(review_url, {'decision': 'approve'}, format='json').status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get(url, {'review': 'pending'}).status_code, 200)
        self.assertEqual(self.client.post(review_url, {'decision': 'approve'}, format='json').status_code, 200)
        self.staff.refresh_from_db()
        self.assertEqual(self.staff.role, User.Role.BRANCH_ADMIN)
        self.assertEqual(RoleChangeRequest.objects.get(pk=request_id).status, 'APPROVED')
        self.assertEqual(self.client.post(review_url, {'decision': 'reject'}, format='json').status_code, 400)

    def test_super_admin_cannot_approve_own_request(self):
        self.client.force_authenticate(self.admin)
        item = RoleChangeRequest.objects.create(user=self.admin, requested_role=User.Role.STAFF, reason='Change')
        self.assertEqual(self.client.post(reverse('role-request-review', args=[item.pk]), {'decision': 'approve'}, format='json').status_code, 403)

    def test_cancel_request_is_owner_only_and_allows_another_request(self):
        response = self.client.post(reverse('role-requests'), {'requested_role': 'BRANCH_ADMIN', 'reason': 'Manage branch'}, format='json')
        item_id = response.data['id']
        url = reverse('role-request-cancel', args=[item_id])
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(url).status_code, 404)
        self.client.force_authenticate(self.staff)
        self.assertEqual(self.client.post(url).status_code, 200)
        self.assertEqual(self.client.post(url).status_code, 400)
        self.assertEqual(self.client.post(reverse('role-requests'), {'requested_role': 'BRANCH_ADMIN', 'reason': 'Try again'}, format='json').status_code, 201)

    def test_stale_role_request_cannot_be_approved(self):
        response = self.client.post(reverse('role-requests'), {'requested_role': 'SUPER_ADMIN', 'reason': 'More access'}, format='json')
        self.staff.role = User.Role.BRANCH_ADMIN
        self.staff.save(update_fields=['role'])
        self.client.force_authenticate(self.admin)
        url = reverse('role-request-review', args=[response.data['id']])
        self.assertEqual(self.client.post(url, {'decision': 'approve'}, format='json').status_code, 409)
        self.staff.refresh_from_db()
        self.assertEqual(self.staff.role, User.Role.BRANCH_ADMIN)
        self.assertEqual(self.client.post(url, {'decision': 'reject'}, format='json').status_code, 200)

    def test_review_requires_branch_for_non_super_admin_and_records_audit(self):
        from audit.models import AuditLog

        response = self.client.post(reverse('role-requests'), {'requested_role': 'BRANCH_ADMIN', 'reason': 'Manage branch'}, format='json')
        item_id = response.data['id']
        self.staff.branches.clear()
        self.client.force_authenticate(self.admin)
        review = reverse('role-request-review', args=[item_id])
        self.assertEqual(self.client.post(review, {'decision': 'approve'}, format='json').status_code, 400)
        self.staff.branches.add(self.branch)
        self.assertEqual(self.client.post(review, {'decision': 'approve'}, format='json').status_code, 200)
        self.assertTrue(AuditLog.objects.filter(model_name='accounts.RoleChangeRequest', object_id=str(item_id), reason='Role change request reviewed').exists())
        self.assertTrue(AuditLog.objects.filter(model_name='accounts.User', object_id=str(self.staff.pk), reason='Role change request approved').exists())
