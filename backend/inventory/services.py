from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from audit.models import AuditLog
from audit.services import model_snapshot, record_audit

from .models import MedicineBatch, StockMovement

MANUAL_MOVEMENT_TYPES = {
    StockMovement.MovementType.RESTOCK,
    StockMovement.MovementType.PURCHASE,
    StockMovement.MovementType.ADJUSTMENT_IN,
    StockMovement.MovementType.ADJUSTMENT_OUT,
    StockMovement.MovementType.RETURN,
    StockMovement.MovementType.DAMAGED,
    StockMovement.MovementType.EXPIRED,
}

OUTFLOW_MOVEMENT_TYPES = {
    StockMovement.MovementType.ADJUSTMENT_OUT,
    StockMovement.MovementType.DAMAGED,
    StockMovement.MovementType.EXPIRED,
}

REFERENCE_TYPE_BY_MOVEMENT = {
    StockMovement.MovementType.PURCHASE: StockMovement.ReferenceType.PURCHASE,
    StockMovement.MovementType.RETURN: StockMovement.ReferenceType.RETURN,
    StockMovement.MovementType.RESTOCK: StockMovement.ReferenceType.ADJUSTMENT,
    StockMovement.MovementType.ADJUSTMENT_IN: StockMovement.ReferenceType.ADJUSTMENT,
    StockMovement.MovementType.ADJUSTMENT_OUT: StockMovement.ReferenceType.ADJUSTMENT,
    StockMovement.MovementType.DAMAGED: StockMovement.ReferenceType.ADJUSTMENT,
    StockMovement.MovementType.EXPIRED: StockMovement.ReferenceType.ADJUSTMENT,
}


def _validate_manual_movement(movement_type: str, quantity_change: int, reason: str) -> None:
    if movement_type not in MANUAL_MOVEMENT_TYPES:
        raise ValidationError(
            {'movement_type': 'This movement type cannot be created manually.'}
        )
    if quantity_change == 0:
        raise ValidationError({'quantity_change': 'Quantity change cannot be zero.'})

    if movement_type in OUTFLOW_MOVEMENT_TYPES and quantity_change > 0:
        raise ValidationError(
            {'quantity_change': 'This movement type must deduct stock.'}
        )
    if movement_type not in OUTFLOW_MOVEMENT_TYPES and quantity_change < 0:
        raise ValidationError(
            {'quantity_change': 'This movement type must add stock.'}
        )
    if movement_type in (
        StockMovement.MovementType.DAMAGED,
        StockMovement.MovementType.EXPIRED,
    ) and not reason.strip():
        raise ValidationError(
            {'reason': 'A reason is required for damaged or expired stock.'}
        )


@transaction.atomic
def create_batch_with_stock(
    *,
    medicine,
    branch,
    batch_number: str,
    expiry_date,
    quantity: int,
    performed_by,
    price=None,
    reason: str = 'Initial batch stock',
) -> MedicineBatch:
    """Create a medicine batch and record initial stock movement if quantity > 0."""
    if quantity < 0:
        raise ValidationError({'quantity': 'Quantity cannot be negative.'})

    if not performed_by.has_branch_access(branch.id):
        raise PermissionDenied(
            'You do not have access to manage inventory for this branch.'
        )

    batch = MedicineBatch.objects.create(
        medicine=medicine,
        branch=branch,
        batch_number=batch_number,
        expiry_date=expiry_date,
        price=price,
        quantity=quantity,
    )

    if quantity > 0:
        StockMovement.objects.create(
            branch=branch,
            medicine=medicine,
            batch=batch,
            movement_type=StockMovement.MovementType.RESTOCK,
            quantity_change=quantity,
            previous_quantity=0,
            new_quantity=quantity,
            reason=reason,
            reference_type=StockMovement.ReferenceType.NONE,
            performed_by=performed_by,
        )

    record_audit(
        actor=performed_by,
        action=AuditLog.Action.CREATE,
        instance=batch,
        branch=branch,
        after=model_snapshot(batch),
        reason=reason,
    )
    return batch


@transaction.atomic
def adjust_batch_stock(
    *,
    batch_id: int,
    quantity_change: int,
    movement_type: str,
    performed_by,
    reason: str = '',
    reference_id: str = '',
) -> MedicineBatch:
    """Atomically adjust batch quantity with row-level locking and movement logging."""
    _validate_manual_movement(movement_type, quantity_change, reason)

    batch = (
        MedicineBatch.objects.select_for_update()
        .select_related('medicine', 'branch')
        .get(pk=batch_id)
    )

    if not performed_by.has_branch_access(batch.branch_id):
        raise PermissionDenied(
            'You do not have access to manage inventory for this branch.'
        )

    previous_quantity = batch.quantity
    new_quantity = previous_quantity + quantity_change

    if new_quantity < 0:
        raise ValidationError(
            {
                'quantity_change': (
                    f'Insufficient stock in batch {batch.batch_number}. '
                    f'Available: {previous_quantity}, requested change: {quantity_change}.'
                )
            }
        )

    batch.quantity = new_quantity
    batch.save(update_fields=['quantity', 'updated_at'])

    StockMovement.objects.create(
        branch=batch.branch,
        medicine=batch.medicine,
        batch=batch,
        movement_type=movement_type,
        quantity_change=quantity_change,
        previous_quantity=previous_quantity,
        new_quantity=new_quantity,
        reason=reason,
        reference_type=REFERENCE_TYPE_BY_MOVEMENT.get(
            movement_type,
            StockMovement.ReferenceType.NONE,
        ),
        reference_id=reference_id,
        performed_by=performed_by,
    )

    record_audit(
        actor=performed_by,
        action=AuditLog.Action.STOCK_ADJUSTMENT,
        instance=batch,
        branch=batch.branch,
        before={'quantity': previous_quantity},
        after={'quantity': new_quantity},
        reason=reason or movement_type,
    )

    return batch
