import uuid
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from inventory.models import Medicine, MedicineBatch, StockMovement

from .models import SaleInvoice, SaleItem


def _generate_invoice_number() -> str:
    today_str = timezone.localdate().strftime('%Y%m%d')
    suffix = uuid.uuid4().hex[:8].upper()
    return f'INV-{today_str}-{suffix}'


@transaction.atomic
def create_sale_invoice(
    *,
    branch,
    sold_by,
    items_data: list[dict],
    customer_name: str = '',
    customer_phone: str = '',
    discount_amount: Decimal = Decimal('0.00'),
    idempotency_key: str | None = None,
) -> tuple[SaleInvoice, bool]:
    """
    Create a sales invoice and atomically deduct batch stock.

    Uses PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) in deterministic
    order to prevent overselling and deadlocks under concurrent requests, and
    supports `idempotency_key` to prevent duplicate stock deductions.
    """
    if not sold_by.has_branch_access(branch.id):
        raise PermissionDenied('You do not have access to create sales for this branch.')

    if not branch.is_active:
        raise ValidationError({'branch': 'Cannot create a sale for an inactive branch.'})

    if not items_data:
        raise ValidationError({'items': 'At least one medicine item is required.'})

    if discount_amount < Decimal('0.00'):
        raise ValidationError({'discount_amount': 'Discount cannot be negative.'})

    if idempotency_key:
        existing = (
            SaleInvoice.objects.prefetch_related('items__medicine', 'items__batch')
            .filter(branch=branch, idempotency_key=idempotency_key)
            .first()
        )
        if existing is not None:
            return existing, False

    today = timezone.localdate()

    # Sort items deterministically by medicine_id to avoid lock-order deadlocks.
    sorted_items = sorted(items_data, key=lambda x: (x['medicine'].id, x.get('batch').id if x.get('batch') else 0))

    # Pre-lock all relevant batches for the requested medicines in this branch.
    medicine_ids = sorted({item['medicine'].id for item in sorted_items})
    locked_batches = list(
        MedicineBatch.objects.select_for_update()
        .select_related('medicine')
        .filter(
            branch=branch,
            medicine_id__in=medicine_ids,
        )
        .order_by('id')
    )
    batches_by_id = {b.id: b for b in locked_batches}

    allocations = []
    subtotal = Decimal('0.00')

    for item in sorted_items:
        medicine: Medicine = item['medicine']
        requested_qty: int = item['quantity']
        explicit_batch: MedicineBatch | None = item.get('batch')

        if not medicine.is_active:
            raise ValidationError(
                {'items': f'Medicine "{medicine.name}" is inactive and cannot be sold.'}
            )

        if explicit_batch is not None:
            batch = batches_by_id.get(explicit_batch.id)
            if batch is None or batch.branch_id != branch.id or batch.medicine_id != medicine.id:
                raise ValidationError(
                    {'items': f'Batch {explicit_batch.id} does not belong to {medicine.name} in this branch.'}
                )
            if batch.expiry_date < today:
                raise ValidationError(
                    {'items': f'Batch {batch.batch_number} of "{medicine.name}" is expired.'}
                )
            if batch.quantity < requested_qty:
                raise ValidationError(
                    {
                        'items': (
                            f'Insufficient stock for "{medicine.name}" in batch {batch.batch_number}. '
                            f'Available: {batch.quantity}, requested: {requested_qty}.'
                        )
                    }
                )
            selected_batches = [(batch, requested_qty)]
        else:
            candidate_batches = sorted(
                (
                    b
                    for b in locked_batches
                    if b.medicine_id == medicine.id and b.expiry_date >= today and b.quantity > 0
                ),
                key=lambda b: (b.expiry_date, b.id),
            )
            total_available = sum(b.quantity for b in candidate_batches)
            if total_available < requested_qty:
                raise ValidationError(
                    {
                        'items': (
                            f'Insufficient non-expired stock for "{medicine.name}" in branch {branch.code}. '
                            f'Available: {total_available}, requested: {requested_qty}.'
                        )
                    }
                )
            remaining = requested_qty
            selected_batches = []
            for batch in candidate_batches:
                if remaining <= 0:
                    break
                take = min(batch.quantity, remaining)
                selected_batches.append((batch, take))
                remaining -= take

        for batch, take in selected_batches:
            unit_price = batch.effective_price
            line_total = (unit_price * take).quantize(Decimal('0.01'))
            subtotal += line_total
            allocations.append((medicine, batch, take, unit_price, line_total))

    if discount_amount > subtotal:
        raise ValidationError(
            {'discount_amount': f'Discount ({discount_amount}) cannot exceed subtotal ({subtotal}).'}
        )

    total_amount = (subtotal - discount_amount).quantize(Decimal('0.01'))
    invoice_number = _generate_invoice_number()

    try:
        with transaction.atomic():
            invoice = SaleInvoice.objects.create(
                invoice_number=invoice_number,
                branch=branch,
                sold_by=sold_by,
                customer_name=customer_name,
                customer_phone=customer_phone,
                subtotal=subtotal,
                discount_amount=discount_amount,
                total_amount=total_amount,
                idempotency_key=idempotency_key or None,
            )
    except IntegrityError:
        if idempotency_key:
            existing = (
                SaleInvoice.objects.prefetch_related('items__medicine', 'items__batch')
                .filter(branch=branch, idempotency_key=idempotency_key)
                .first()
            )
            if existing is not None:
                return existing, False
        raise

    for medicine, batch, take, unit_price, line_total in allocations:
        previous_qty = batch.quantity
        new_qty = previous_qty - take
        batch.quantity = new_qty
        batch.save(update_fields=['quantity', 'updated_at'])

        SaleItem.objects.create(
            invoice=invoice,
            medicine=medicine,
            batch=batch,
            quantity=take,
            unit_price=unit_price,
            line_total=line_total,
        )

        StockMovement.objects.create(
            branch=branch,
            medicine=medicine,
            batch=batch,
            movement_type=StockMovement.MovementType.SALE,
            quantity_change=-take,
            previous_quantity=previous_qty,
            new_quantity=new_qty,
            reason=f'Sale {invoice.invoice_number}',
            reference_id=invoice.invoice_number,
            performed_by=sold_by,
        )

    invoice = SaleInvoice.objects.prefetch_related('items__medicine', 'items__batch').get(pk=invoice.pk)
    return invoice, True
