from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework.test import APIClient

from branches.models import Branch
from accounts.models import RoleChangeRequest

User = get_user_model()


class ConcurrentRoleReviewTests(TransactionTestCase):
    def test_only_one_review_can_complete(self):
        branch = Branch.objects.create(name='Main', code='MAIN', address='Main road')
        user = User.objects.create_user(username='staff', email='staff@example.test', password='StrongPassword123!', role=User.Role.STAFF)
        user.branches.add(branch)
        admin = User.objects.create_user(username='admin', email='admin@example.test', password='StrongPassword123!', role=User.Role.SUPER_ADMIN)
        item = RoleChangeRequest.objects.create(user=user, original_role=User.Role.STAFF, requested_role=User.Role.BRANCH_ADMIN, reason='Review')
        barrier = Barrier(2)

        def review(decision):
            close_old_connections()
            try:
                client = APIClient()
                client.force_authenticate(user=User.objects.get(pk=admin.pk))
                barrier.wait(timeout=10)
                return client.post(reverse('role-request-review', args=[item.pk]), {'decision': decision}, format='json').status_code
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(review, ['approve', 'reject']))
        self.assertEqual(sorted(statuses), [200, 400])
        item.refresh_from_db()
        user.refresh_from_db()
        self.assertEqual(user.role, User.Role.BRANCH_ADMIN if item.status == 'APPROVED' else User.Role.STAFF)
