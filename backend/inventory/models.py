from django.conf import settings
from django.db import models
from django.db.models import Q

STOCK_MOVEMENT_OUTFLOW_TYPES = (
    'SALE',
    'ADJUSTMENT_OUT',
    'DAMAGED',
    'EXPIRED',
)
STOCK_MOVEMENT_INFLOW_TYPES = (
    'RESTOCK',
    'PURCHASE',
    'ADJUSTMENT_IN',
    'RETURN',
)


class Medicine(models.Model):
    """Catalog definition for a medicine."""

    name = models.CharField(max_length=200)
    sku = models.CharField(max_length=64, unique=True)
    category = models.CharField(max_length=100)
    manufacturer = models.CharField(max_length=150, blank=True)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']
        constraints = [
            models.CheckConstraint(
                condition=Q(price__gte=0),
                name='medicine_price_non_negative',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.name} ({self.sku})'


class MedicineBatch(models.Model):
    """Branch-specific batch inventory for a medicine."""

    medicine = models.ForeignKey(
        Medicine,
        on_delete=models.PROTECT,
        related_name='batches',
    )
    branch = models.ForeignKey(
        'branches.Branch',
        on_delete=models.PROTECT,
        related_name='medicine_batches',
    )
    batch_number = models.CharField(max_length=64)
    expiry_date = models.DateField()
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text='Optional batch-specific price; defaults to medicine price.',
    )
    quantity = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['expiry_date', 'id']
        verbose_name_plural = 'medicine batches'
        constraints = [
            models.UniqueConstraint(
                fields=['medicine', 'branch', 'batch_number'],
                name='unique_medicine_branch_batch',
            ),
            models.CheckConstraint(
                condition=Q(quantity__gte=0),
                name='batch_quantity_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(price__isnull=True) | Q(price__gte=0),
                name='batch_price_non_negative',
            ),
        ]

    @property
    def effective_price(self):
        return self.price if self.price is not None else self.medicine.price

    def __str__(self) -> str:
        return f'{self.medicine.name} | {self.branch.code} | {self.batch_number}'


class StockMovement(models.Model):
    """Immutable audit ledger of all branch inventory changes."""

    class MovementType(models.TextChoices):
        RESTOCK = 'RESTOCK', 'Restock'
        PURCHASE = 'PURCHASE', 'Purchase'
        ADJUSTMENT_IN = 'ADJUSTMENT_IN', 'Adjustment In'
        ADJUSTMENT_OUT = 'ADJUSTMENT_OUT', 'Adjustment Out'
        SALE = 'SALE', 'Sale'
        RETURN = 'RETURN', 'Return'
        DAMAGED = 'DAMAGED', 'Damaged'
        EXPIRED = 'EXPIRED', 'Expired'

    class ReferenceType(models.TextChoices):
        INVOICE = 'INVOICE', 'Sales Invoice'
        PURCHASE = 'PURCHASE', 'Purchase'
        ADJUSTMENT = 'ADJUSTMENT', 'Adjustment'
        RETURN = 'RETURN', 'Return'
        NONE = 'NONE', 'None'

    branch = models.ForeignKey(
        'branches.Branch',
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    medicine = models.ForeignKey(
        Medicine,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    batch = models.ForeignKey(
        MedicineBatch,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    movement_type = models.CharField(
        max_length=20,
        choices=MovementType.choices,
    )
    quantity_change = models.IntegerField()
    previous_quantity = models.PositiveIntegerField()
    new_quantity = models.PositiveIntegerField()
    reason = models.CharField(max_length=255, blank=True)
    reference_type = models.CharField(
        max_length=20,
        choices=ReferenceType.choices,
        default=ReferenceType.NONE,
    )
    reference_id = models.CharField(max_length=64, blank=True)
    performed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name='stock_movements',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=Q(previous_quantity__gte=0) & Q(new_quantity__gte=0),
                name='stock_movement_quantities_non_negative',
            ),
            models.CheckConstraint(
                condition=Q(
                    quantity_change=models.F('new_quantity')
                    - models.F('previous_quantity')
                ),
                name='stock_movement_change_matches_quantities',
            ),
            models.CheckConstraint(
                condition=(
                    ~Q(movement_type__in=STOCK_MOVEMENT_OUTFLOW_TYPES)
                    | Q(quantity_change__lt=0)
                ),
                name='stock_movement_outflow_negative',
            ),
            models.CheckConstraint(
                condition=(
                    ~Q(movement_type__in=STOCK_MOVEMENT_INFLOW_TYPES)
                    | Q(quantity_change__gt=0)
                ),
                name='stock_movement_inflow_positive',
            ),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValueError(
                'Stock movements are immutable; create a compensating movement instead.'
            )
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValueError('Stock movements are immutable and cannot be deleted.')

    def __str__(self) -> str:
        return (
            f'{self.movement_type} {self.quantity_change:+d} '
            f'({self.medicine.name} @ {self.branch.code})'
        )
