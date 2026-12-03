from django.contrib.auth.models import AbstractUser, UserManager as DjangoUserManager
from django.db import models


class UserManager(DjangoUserManager):
    """Custom manager ensuring superusers receive the SUPER_ADMIN role."""

    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault('role', User.Role.SUPER_ADMIN)
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        return super().create_superuser(username, email=email, password=password, **extra_fields)


class User(AbstractUser):
    """Custom user model with pharmacy role and branch assignments."""

    class Role(models.TextChoices):
        SUPER_ADMIN = 'SUPER_ADMIN', 'Super Admin'
        BRANCH_ADMIN = 'BRANCH_ADMIN', 'Branch Admin'
        STAFF = 'STAFF', 'Staff'

    email = models.EmailField(unique=True)
    role = models.CharField(
        max_length=20,
        choices=Role.choices,
        default=Role.STAFF,
    )
    branches = models.ManyToManyField(
        'branches.Branch',
        related_name='users',
        blank=True,
    )

    objects = UserManager()

    class Meta:
        ordering = ['id']

    @property
    def is_super_admin(self) -> bool:
        return self.role == self.Role.SUPER_ADMIN or self.is_superuser

    @property
    def is_branch_admin(self) -> bool:
        return self.role == self.Role.BRANCH_ADMIN

    @property
    def is_staff_role(self) -> bool:
        return self.role == self.Role.STAFF

    def has_branch_access(self, branch_id: int) -> bool:
        if self.is_super_admin:
            return True
        return self.branches.filter(id=branch_id).exists()

    def get_authorized_branches(self):
        from branches.models import Branch

        if self.is_super_admin:
            return Branch.objects.all()
        return self.branches.all()

    def __str__(self) -> str:
        return f'{self.username} ({self.role})'


class RoleChangeRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'
        CANCELLED = 'CANCELLED', 'Cancelled'

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='role_change_requests')
    original_role = models.CharField(max_length=20, choices=User.Role.choices, null=True)
    requested_role = models.CharField(max_length=20, choices=User.Role.choices)
    reason = models.TextField(max_length=1000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='reviewed_role_requests')

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [models.UniqueConstraint(fields=['user'], condition=models.Q(status='PENDING'), name='one_pending_role_request_per_user')]
