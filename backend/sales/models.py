from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import F, Q


class SaleInvoice(models.Model):
    """Sales invoice header for a pharmacy branch."""

    invoice_number = models.CharField(max_length=64, unique=True)
    branch = models.ForeignKey(
        'branches.Branch',
        on_delete=models.PROTECT,
        related_name='sales_invoices',
    )
    sold_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='sales_invoices',
    )
    customer_name = models.CharField(max_length=150, blank=True)
    customer_phone = models.CharField(max_length=32, blank=True)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    discount_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_amount = models.DecimalField(max_digits=12, decimal_places=2)
    idempotency_key = models.CharField(max_length=128, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['sold_by', 'branch', 'idempotency_key'],
                condition=Q(idempotency_key__isnull=False),
                name='unique_sold_by_branch_idempotency_key',
            ),
            models.CheckConstraint(
                condition=Q(subtotal__gte=0),
                name='invoice_subtotal_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__gte=0),
                name='invoice_discount_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(total_amount__gte=0),
                name='invoice_total_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__lte=F('subtotal')),
                name='invoice_discount_lte_subtotal',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.invoice_number} ({self.branch.code}) - {self.total_amount}'


class SaleItem(models.Model):
    """Line item belonging to a sales invoice, tied to a specific batch."""

    invoice = models.ForeignKey(
        SaleInvoice,
        on_delete=models.CASCADE,
        related_name='items',
    )
    medicine = models.ForeignKey(
        'inventory.Medicine',
        on_delete=models.PROTECT,
        related_name='sale_items',
    )
    batch = models.ForeignKey(
        'inventory.MedicineBatch',
        on_delete=models.PROTECT,
        related_name='sale_items',
    )
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    line_total = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ['id']
        constraints = [
            models.CheckConstraint(
                condition=Q(quantity__gt=0),
                name='sale_item_quantity_positive',
            ),
            models.CheckConstraint(
                condition=Q(unit_price__gte=0),
                name='sale_item_unit_price_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(line_total__gte=0),
                name='sale_item_line_total_non_negative',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.invoice.invoice_number} - {self.medicine.name} x{self.quantity}'


class IdempotencyRecord(models.Model):
    """Tracks the lifecycle and result of an idempotent billing request.

    The record is reserved (IN_PROGRESS) in its own committed transaction before
    the invoice transaction starts, so concurrent retries can see that work is
    already happening. It is marked COMPLETED inside the invoice transaction or
    FAILED in a separate transaction after a rollback.
    """

    class Status(models.TextChoices):
        IN_PROGRESS = 'IN_PROGRESS', 'In Progress'
        COMPLETED = 'COMPLETED', 'Completed'
        FAILED = 'FAILED', 'Failed'

    key = models.CharField(max_length=128)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='idempotency_records',
    )
    branch = models.ForeignKey(
        'branches.Branch',
        on_delete=models.PROTECT,
        related_name='idempotency_records',
    )
    operation = models.CharField(max_length=64, default='sale.create')
    request_hash = models.CharField(max_length=64)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.IN_PROGRESS,
    )
    response_status = models.PositiveSmallIntegerField(null=True, blank=True)
    invoice = models.ForeignKey(
        SaleInvoice,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='idempotency_records',
    )
    error_detail = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(
                fields=['user', 'branch', 'operation', 'key'],
                name='unique_idempotency_scope',
            ),
        ]
        indexes = [
            models.Index(fields=['status', 'updated_at']),
        ]

    def __str__(self) -> str:
        return f'{self.operation}:{self.key} ({self.status})'
