from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.urls import reverse
from django.core.cache import cache
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from branches.models import Branch

User = get_user_model()


class SessionRevocationTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.branch = Branch.objects.create(name='Main', code='MAIN', address='Main road')
        self.user = User.objects.create_user(username='staff', email='staff@example.test', password='StrongPassword123!', role=User.Role.STAFF)
        self.user.branches.add(self.branch)
        self.admin = User.objects.create_user(username='admin', email='admin@example.test', password='StrongPassword123!', role=User.Role.SUPER_ADMIN)

    def tokens(self):
        response = self.client.post(reverse('auth-login'), {'username': 'staff', 'password': 'StrongPassword123!'}, format='json')
        self.assertEqual(response.status_code, 200)
        return response.data

    def assert_old_session_invalid(self, tokens):
        self.client.force_authenticate(user=None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        self.assertEqual(self.client.get(reverse('auth-me')).status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post(reverse('auth-refresh'), {'refresh': tokens['refresh']}, format='json').status_code, 401)
        response = self.client.post(reverse('auth-login'), {'username': 'staff', 'password': 'NewStrongPass123!'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
        self.assertEqual(self.client.get(reverse('auth-me')).status_code, 200)

    def test_self_service_password_change_revokes_access_and_refresh(self):
        tokens = self.tokens()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        response = self.client.post(reverse('profile-password'), {'current_password': 'StrongPassword123!', 'new_password': 'NewStrongPass123!'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assert_old_session_invalid(tokens)

    def test_password_reset_revokes_access_and_refresh(self):
        tokens = self.tokens()
        self.user.refresh_from_db()
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)
        response = self.client.post(reverse('auth-password-reset-confirm'), {'uid': uid, 'token': token, 'new_password': 'NewStrongPass123!'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assert_old_session_invalid(tokens)

    def test_admin_password_change_revokes_access_and_refresh(self):
        tokens = self.tokens()
        self.client.force_authenticate(self.admin)
        response = self.client.patch(reverse('user-detail', args=[self.user.pk]), {'password': 'NewStrongPass123!'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assert_old_session_invalid(tokens)

    def test_rotated_refresh_token_also_revoked(self):
        tokens = self.tokens()
        rotated = self.client.post(reverse('auth-refresh'), {'refresh': tokens['refresh']}, format='json')
        self.assertEqual(rotated.status_code, 200)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.patch(reverse('user-detail', args=[self.user.pk]), {'password': 'NewStrongPass123!'}, format='json').status_code, 200)
        self.assert_old_session_invalid(rotated.data)

    def test_legacy_tokens_without_password_claim_are_rejected(self):
        refresh = RefreshToken.for_user(self.user)
        del refresh['hash_password']
        access = str(refresh.access_token)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')
        self.assertEqual(self.client.get(reverse('auth-me')).status_code, 401)
        self.client.credentials()
        self.assertEqual(self.client.post(reverse('auth-refresh'), {'refresh': str(refresh)}, format='json').status_code, 401)
