import hashlib
import json
import logging
import uuid
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from audit.models import AuditLog
from audit.services import record_audit
from inventory.models import Medicine, MedicineBatch, StockMovement

from .models import IdempotencyRecord, SaleInvoice, SaleItem

logger = logging.getLogger(__name__)


class IdempotencyConflict(APIException):
    status_code = 409
    default_detail = 'A request with this Idempotency-Key is already in progress.'
    default_code = 'idempotency_conflict'


def _generate_invoice_number() -> str:
    today_str = timezone.localdate().strftime('%Y%m%d')
    suffix = uuid.uuid4().hex[:8].upper()
    return f'INV-{today_str}-{suffix}'


def _canonical_decimal(value) -> str:
    return str(Decimal(value).quantize(Decimal('0.01')))


def _compute_request_hash(
    *,
    branch,
    items_data: list[dict],
    customer_name: str,
    customer_phone: str,
    discount_amount: Decimal,
) -> str:
    canonical_items = sorted(
        (
            {
                'medicine': item['medicine'].id,
                'batch': item['batch'].id if item.get('batch') else None,
                'quantity': item['quantity'],
            }
            for item in items_data
        ),
        key=lambda item: (item['medicine'], item['batch'] or 0, item['quantity']),
    )
    payload = {
        'branch': branch.id,
        'customer_name': customer_name,
        'customer_phone': customer_phone,
        'discount_amount': _canonical_decimal(discount_amount),
        'items': canonical_items,
    }
    encoded = json.dumps(
        payload,
        sort_keys=True,
        separators=(',', ':'),
    ).encode('utf-8')
    return hashlib.sha256(encoded).hexdigest()


def _format_error(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        try:
            detail = json.dumps(exc.detail, default=str)
        except TypeError:  # pragma: no cover - defensive
            detail = str(exc.detail)
    else:
        detail = f'{type(exc).__name__}: {exc}'
    return detail[:2000]


def _reserve_idempotency(
    *,
    key: str,
    user,
    branch,
    operation: str,
    request_hash: str,
) -> tuple[IdempotencyRecord, SaleInvoice | None]:
    """Reserve a key or return the original invoice for a completed request.

    Reservation is committed before invoice processing so concurrent retries
    observe IN_PROGRESS instead of double-selling stock.
    """
    try:
        with transaction.atomic():
            record = IdempotencyRecord.objects.create(
                key=key,
                user=user,
                branch=branch,
                operation=operation,
                request_hash=request_hash,
                status=IdempotencyRecord.Status.IN_PROGRESS,
            )
        return record, None
    except IntegrityError:
        pass

    with transaction.atomic():
        try:
            record = IdempotencyRecord.objects.select_for_update().get(
                user=user,
                branch=branch,
                operation=operation,
                key=key,
            )
        except IdempotencyRecord.DoesNotExist:
            raise IdempotencyConflict(
                'Conflicting idempotent request. Please retry with the same key.'
            )

        if record.request_hash != request_hash:
            raise IdempotencyConflict(
                'This Idempotency-Key was already used with a different request payload.'
            )

        if record.status == IdempotencyRecord.Status.COMPLETED:
            if record.invoice_id is None:
                raise IdempotencyConflict(
                    'The original request completed but its result is unavailable.'
                )
            return record, record.invoice

        if record.status == IdempotencyRecord.Status.IN_PROGRESS:
            # Recover a committed invoice whose record update was interrupted.
            existing_invoice = (
                SaleInvoice.objects.filter(
                    sold_by=user,
                    branch=branch,
                    idempotency_key=key,
                )
                .prefetch_related('items__medicine', 'items__batch')
                .first()
            )
            if existing_invoice is not None:
                record.status = IdempotencyRecord.Status.COMPLETED
                record.invoice = existing_invoice
                record.response_status = 201
                record.error_detail = ''
                record.save(
                    update_fields=[
                        'status',
                        'invoice',
                        'response_status',
                        'error_detail',
                        'updated_at',
                    ]
                )
                return record, existing_invoice

            timeout = getattr(
                settings,
                'IDEMPOTENCY_IN_PROGRESS_TIMEOUT_SECONDS',
                60,
            )
            if record.updated_at <= timezone.now() - timedelta(seconds=timeout):
                # Crashed worker: allow one retry to take over the key.
                record.updated_at = timezone.now()
                record.save(update_fields=['updated_at'])
                return record, None

            raise IdempotencyConflict(
                'A request with this Idempotency-Key is already in progress.'
            )

        # FAILED requests may be retried with the same payload.
        record.status = IdempotencyRecord.Status.IN_PROGRESS
        record.response_status = None
        record.error_detail = ''
        record.save(
            update_fields=['status', 'response_status', 'error_detail', 'updated_at']
        )
        return record, None


def _mark_idempotency_failed(record: IdempotencyRecord, exc: Exception) -> None:
    """Persist a failure after the business transaction has rolled back."""
    try:
        with transaction.atomic():
            IdempotencyRecord.objects.filter(
                pk=record.pk,
                status=IdempotencyRecord.Status.IN_PROGRESS,
            ).update(
                status=IdempotencyRecord.Status.FAILED,
                error_detail=_format_error(exc),
                response_status=None,
                updated_at=timezone.now(),
            )
    except Exception:  # pragma: no cover - never mask the original failure
        logger.exception('Failed to persist idempotency failure for key %s', record.key)


def _create_sale_invoice(
    *,
    branch,
    sold_by,
    items_data: list[dict],
    customer_name: str,
    customer_phone: str,
    discount_amount: Decimal,
    idempotency_key: str | None,
) -> SaleInvoice:
    """Create invoice, items, stock movements, and audit entry in one transaction."""
    today = timezone.localdate()

    # Deterministic order avoids deadlocks when concurrent sales lock batches.
    sorted_items = sorted(
        items_data,
        key=lambda item: (
            item['medicine'].id,
            item['batch'].id if item.get('batch') else 0,
            item['quantity'],
        ),
    )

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
    batches_by_id = {batch.id: batch for batch in locked_batches}
    available_quantity = {batch.id: batch.quantity for batch in locked_batches}
    running_quantity = dict(available_quantity)

    allocations = []
    subtotal = Decimal('0.00')

    for item in sorted_items:
        medicine: Medicine = item['medicine']
        requested_qty: int = item['quantity']
        explicit_batch: MedicineBatch | None = item.get('batch')

        if requested_qty <= 0:
            raise ValidationError({'items': 'Quantity must be greater than zero.'})

        if not medicine.is_active:
            raise ValidationError(
                {'items': f'Medicine "{medicine.name}" is inactive and cannot be sold.'}
            )

        if explicit_batch is not None:
            batch = batches_by_id.get(explicit_batch.id)
            if (
                batch is None
                or batch.branch_id != branch.id
                or batch.medicine_id != medicine.id
            ):
                raise ValidationError(
                    {
                        'items': (
                            f'Batch {explicit_batch.id} does not belong to '
                            f'{medicine.name} in this branch.'
                        )
                    }
                )
            if batch.expiry_date < today:
                raise ValidationError(
                    {'items': f'Batch {batch.batch_number} of "{medicine.name}" is expired.'}
                )
            available = available_quantity[batch.id]
            if available < requested_qty:
                raise ValidationError(
                    {
                        'items': (
                            f'Insufficient stock for "{medicine.name}" in batch '
                            f'{batch.batch_number}. Available: {available}, '
                            f'requested: {requested_qty}.'
                        )
                    }
                )
            selected_batches = [(batch, requested_qty)]
        else:
            candidate_batches = sorted(
                (
                    batch
                    for batch in locked_batches
                    if batch.medicine_id == medicine.id
                    and batch.expiry_date >= today
                    and available_quantity[batch.id] > 0
                ),
                key=lambda batch: (batch.expiry_date, batch.id),
            )
            total_available = sum(
                available_quantity[batch.id] for batch in candidate_batches
            )
            if total_available < requested_qty:
                raise ValidationError(
                    {
                        'items': (
                            f'Insufficient non-expired stock for "{medicine.name}" '
                            f'in branch {branch.code}. Available: {total_available}, '
                            f'requested: {requested_qty}.'
                        )
                    }
                )
            remaining = requested_qty
            selected_batches = []
            for batch in candidate_batches:
                if remaining <= 0:
                    break
                take = min(available_quantity[batch.id], remaining)
                if take <= 0:
                    continue
                selected_batches.append((batch, take))
                remaining -= take

        for batch, take in selected_batches:
            previous_qty = running_quantity[batch.id]
            new_qty = previous_qty - take
            available_quantity[batch.id] = new_qty
            running_quantity[batch.id] = new_qty

            unit_price = batch.effective_price
            line_total = (unit_price * take).quantize(Decimal('0.01'))
            subtotal += line_total
            allocations.append(
                (
                    medicine,
                    batch,
                    take,
                    unit_price,
                    line_total,
                    previous_qty,
                    new_qty,
                )
            )

    if discount_amount > subtotal:
        raise ValidationError(
            {'discount_amount': f'Discount ({discount_amount}) cannot exceed subtotal ({subtotal}).'}
        )

    total_amount = (subtotal - discount_amount).quantize(Decimal('0.01'))
    invoice_number = _generate_invoice_number()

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

    for medicine, batch, take, unit_price, line_total, previous_qty, new_qty in allocations:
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
            reference_type=StockMovement.ReferenceType.INVOICE,
            reference_id=invoice.invoice_number,
            performed_by=sold_by,
        )

    record_audit(
        actor=sold_by,
        action=AuditLog.Action.SALE,
        instance=invoice,
        branch=branch,
        after={
            'invoice_number': invoice.invoice_number,
            'branch': branch.id,
            'subtotal': str(subtotal),
            'discount_amount': str(discount_amount),
            'total_amount': str(total_amount),
            'item_count': len(allocations),
            'customer_name': customer_name,
        },
        reason='Sale invoice created',
    )

    return SaleInvoice.objects.prefetch_related(
        'items__medicine',
        'items__batch',
    ).get(pk=invoice.pk)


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
    """Create a sales invoice and atomically deduct batch stock.

    Stock rows are locked with ``SELECT ... FOR UPDATE`` in deterministic order.
    When an idempotency key is supplied the operation is deduplicated across
    retries and concurrent requests.
    """
    if not sold_by.has_branch_access(branch.id):
        raise PermissionDenied('You do not have access to create sales for this branch.')

    if not branch.is_active:
        raise ValidationError({'branch': 'Cannot create a sale for an inactive branch.'})

    if not items_data:
        raise ValidationError({'items': 'At least one medicine item is required.'})

    if discount_amount < Decimal('0.00'):
        raise ValidationError({'discount_amount': 'Discount cannot be negative.'})

    normalized_key = (idempotency_key or '').strip() or None
    record = None

    if normalized_key is not None:
        request_hash = _compute_request_hash(
            branch=branch,
            items_data=items_data,
            customer_name=customer_name,
            customer_phone=customer_phone,
            discount_amount=discount_amount,
        )
        record, replay_invoice = _reserve_idempotency(
            key=normalized_key,
            user=sold_by,
            branch=branch,
            operation='sale.create',
            request_hash=request_hash,
        )
        if replay_invoice is not None:
            replay_invoice = SaleInvoice.objects.prefetch_related(
                'items__medicine',
                'items__batch',
            ).get(pk=replay_invoice.pk)
            return replay_invoice, False

    try:
        with transaction.atomic():
            invoice = _create_sale_invoice(
                branch=branch,
                sold_by=sold_by,
                items_data=items_data,
                customer_name=customer_name,
                customer_phone=customer_phone,
                discount_amount=discount_amount,
                idempotency_key=normalized_key,
            )
            if record is not None:
                IdempotencyRecord.objects.filter(pk=record.pk).update(
                    status=IdempotencyRecord.Status.COMPLETED,
                    invoice=invoice,
                    response_status=201,
                    error_detail='',
                    updated_at=timezone.now(),
                )
    except Exception as exc:
        if record is not None:
            _mark_idempotency_failed(record, exc)
        raise

    return invoice, True
