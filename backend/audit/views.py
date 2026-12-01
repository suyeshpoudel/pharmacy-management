from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets

from accounts.permissions import IsAdminRole

from .models import AuditLog
from .serializers import AuditLogSerializer


@extend_schema_view(
    list=extend_schema(tags=['Audit'], summary='List audit log entries'),
    retrieve=extend_schema(tags=['Audit'], summary='Retrieve an audit log entry'),
)
class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    """Read-only, branch-scoped audit trail for administrators."""

    serializer_class = AuditLogSerializer
    permission_classes = [IsAdminRole]
    queryset = AuditLog.objects.all()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return AuditLog.objects.none()

        user = self.request.user
        qs = AuditLog.objects.select_related('actor', 'branch')
        if not user.is_super_admin:
            qs = qs.filter(branch__in=user.branches.all())

        action = self.request.query_params.get('action')
        model_name = self.request.query_params.get('model_name')
        object_id = self.request.query_params.get('object_id')
        branch_id = self.request.query_params.get('branch')
        actor_id = self.request.query_params.get('actor')

        if action:
            qs = qs.filter(action=action)
        if model_name:
            qs = qs.filter(model_name__iexact=model_name)
        if object_id:
            qs = qs.filter(object_id=str(object_id))
        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if actor_id:
            qs = qs.filter(actor_id=actor_id)
        return qs
