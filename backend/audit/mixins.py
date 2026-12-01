from django.db import transaction

from .models import AuditLog
from .services import model_snapshot, record_audit


class AuditLogMixin:
    """Record create/update/delete operations performed through DRF viewsets.

    Subclasses may override ``audit_create``/``audit_update``/``audit_delete``
    when the corresponding operation already logs inside a service.
    """

    audit_create = True
    audit_update = True
    audit_delete = True
    audit_branch_resolver = None

    def resolve_audit_branch(self, instance):
        if self.audit_branch_resolver is not None:
            return self.audit_branch_resolver(instance)
        branch = getattr(instance, 'branch', None)
        if branch is not None:
            return branch
        if instance.__class__.__name__ == 'Branch':
            return instance
        return None

    def perform_create(self, serializer):
        if not self.audit_create:
            return super().perform_create(serializer)
        with transaction.atomic():
            instance = serializer.save()
            record_audit(
                actor=self.request.user,
                action=AuditLog.Action.CREATE,
                instance=instance,
                branch=self.resolve_audit_branch(instance),
                after=model_snapshot(instance),
                request=self.request,
            )
        return instance

    def perform_update(self, serializer):
        if not self.audit_update:
            return super().perform_update(serializer)
        before = model_snapshot(serializer.instance)
        with transaction.atomic():
            instance = serializer.save()
            record_audit(
                actor=self.request.user,
                action=AuditLog.Action.UPDATE,
                instance=instance,
                branch=self.resolve_audit_branch(instance),
                before=before,
                after=model_snapshot(instance),
                request=self.request,
            )
        return instance

    def perform_destroy(self, instance):
        if not self.audit_delete:
            return super().perform_destroy(instance)
        branch = self.resolve_audit_branch(instance)
        before = model_snapshot(instance)
        model_name = instance._meta.label
        object_id = str(instance.pk)
        object_repr = str(instance)[:255]
        with transaction.atomic():
            super().perform_destroy(instance)
            record_audit(
                actor=self.request.user,
                action=AuditLog.Action.DELETE,
                model_name=model_name,
                object_id=object_id,
                object_repr=object_repr,
                branch=branch,
                before=before,
                after=None,
                request=self.request,
            )
