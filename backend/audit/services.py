import json
import logging

from django.core.serializers.json import DjangoJSONEncoder

from .models import AuditLog

logger = logging.getLogger(__name__)

SENSITIVE_FIELD_NAMES = frozenset({'password'})


def _json_safe(value):
    return json.loads(json.dumps(value, cls=DjangoJSONEncoder, default=str))


def model_snapshot(instance) -> dict:
    """Return a JSON-safe snapshot of a model instance.

    Password fields are always excluded so authentication secrets can never
    leak into the audit trail. Many-to-many values are stored as primary keys.
    """
    data = {}
    for field in instance._meta.concrete_fields:
        if field.name in SENSITIVE_FIELD_NAMES:
            continue
        data[field.name] = getattr(instance, field.attname)

    for field in instance._meta.many_to_many:
        if field.name in SENSITIVE_FIELD_NAMES:
            continue
        data[field.name] = list(
            getattr(instance, field.name).values_list('pk', flat=True)
        )

    return _json_safe(data)


def record_audit(
    *,
    actor,
    action,
    instance=None,
    model_name: str = '',
    object_id: str = '',
    object_repr: str = '',
    branch=None,
    before: dict | None = None,
    after: dict | None = None,
    reason: str = '',
    request=None,
) -> AuditLog:
    """Persist an audit event.

    Callers should invoke this inside the same database transaction as the
    business operation so a rollback also removes the audit record.
    """
    if instance is not None:
        model_name = instance._meta.label
        object_id = str(instance.pk) if instance.pk is not None else ''
        object_repr = str(instance)[:255]
        if branch is None:
            branch = getattr(instance, 'branch', None)

    actor_obj = actor if getattr(actor, 'is_authenticated', False) else None
    actor_username = getattr(actor_obj, 'username', '') if actor_obj else ''

    ip_address = None
    if request is not None:
        candidate = request.META.get('REMOTE_ADDR')
        if candidate:
            try:
                from ipaddress import ip_address as parse_ip

                parse_ip(candidate)
                ip_address = candidate
            except ValueError:
                logger.debug('Ignoring invalid audit IP address: %s', candidate)

    return AuditLog.objects.create(
        actor=actor_obj,
        actor_username=actor_username,
        action=action,
        model_name=model_name,
        object_id=object_id,
        object_repr=object_repr,
        branch=branch,
        before=_json_safe(before) if before is not None else None,
        after=_json_safe(after) if after is not None else None,
        reason=reason,
        ip_address=ip_address,
    )
