from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    actor_username = serializers.CharField(read_only=True)

    class Meta:
        model = AuditLog
        fields = (
            'id',
            'actor',
            'actor_username',
            'action',
            'model_name',
            'object_id',
            'object_repr',
            'branch',
            'branch_code',
            'before',
            'after',
            'reason',
            'ip_address',
            'created_at',
        )
        read_only_fields = fields
