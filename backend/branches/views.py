from django.db.models.deletion import ProtectedError
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.exceptions import ValidationError

from accounts.permissions import HasBranchAccess, IsSuperAdminOrReadOnly
from audit.mixins import AuditLogMixin

from .models import Branch
from .serializers import BranchSerializer


@extend_schema_view(
    list=extend_schema(tags=['Branches'], summary='List authorized pharmacy branches'),
    retrieve=extend_schema(tags=['Branches'], summary='Retrieve a pharmacy branch'),
    create=extend_schema(tags=['Branches'], summary='Create a pharmacy branch (Super Admin)'),
    update=extend_schema(tags=['Branches'], summary='Update a pharmacy branch (Super Admin)'),
    partial_update=extend_schema(tags=['Branches'], summary='Partially update a pharmacy branch (Super Admin)'),
    destroy=extend_schema(tags=['Branches'], summary='Delete a pharmacy branch (Super Admin)'),
)
class BranchViewSet(AuditLogMixin, viewsets.ModelViewSet):
    """Manage pharmacy branches. Super Admin manages all; others see assigned branches."""

    serializer_class = BranchSerializer
    permission_classes = [IsSuperAdminOrReadOnly, HasBranchAccess]
    queryset = Branch.objects.all()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Branch.objects.none()
        user = self.request.user
        if user.is_super_admin:
            return Branch.objects.all()
        return user.branches.all()

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError:
            raise ValidationError(
                {'detail': 'Cannot delete branch with existing inventory or sales history.'}
            )
