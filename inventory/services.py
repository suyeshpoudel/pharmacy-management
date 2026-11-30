from django.db import transaction
from rest_framework.exceptions import ValidationError

from .models import MedicineBatch, StockMovement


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
            performed_by=performed_by,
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
    if quantity_change == 0:
        raise ValidationError({'quantity_change': 'Quantity change cannot be zero.'})

    batch = (
        MedicineBatch.objects.select_for_update()
        .select_related('medicine', 'branch')
        .get(pk=batch_id)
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
        reference_id=reference_id,
        performed_by=performed_by,
    )

    return batch
