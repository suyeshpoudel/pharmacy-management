from datetime import date

from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import Medicine, MedicineBatch, StockMovement
from .services import create_batch_with_stock


class MedicineSerializer(serializers.ModelSerializer):
    """Serializer for medicine catalog items with branch-scoped stock summary."""

    total_quantity = serializers.SerializerMethodField()
    nearest_expiry_date = serializers.SerializerMethodField()

    class Meta:
        model = Medicine
        fields = (
            'id',
            'name',
            'sku',
            'category',
            'manufacturer',
            'description',
            'price',
            'is_active',
            'total_quantity',
            'nearest_expiry_date',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'total_quantity', 'nearest_expiry_date', 'created_at', 'updated_at')

    def validate_price(self, value):
        if value < 0:
            raise serializers.ValidationError('Price cannot be negative.')
        return value

    def _get_authorized_batches(self, obj):
        request = self.context.get('request')
        qs = obj.batches.filter(quantity__gt=0)
        if request and request.user.is_authenticated and not request.user.is_super_admin:
            qs = qs.filter(branch__in=request.user.branches.all())
        return qs

    def get_total_quantity(self, obj) -> int:
        return sum(self._get_authorized_batches(obj).values_list('quantity', flat=True))

    @extend_schema_field(date)
    def get_nearest_expiry_date(self, obj):
        today = timezone.localdate()
        batch = (
            self._get_authorized_batches(obj)
            .filter(expiry_date__gte=today)
            .order_by('expiry_date')
            .first()
        )
        return batch.expiry_date if batch else None


class MedicineBatchSerializer(serializers.ModelSerializer):
    """Serializer for branch-level medicine batches."""

    medicine_name = serializers.CharField(source='medicine.name', read_only=True)
    medicine_sku = serializers.CharField(source='medicine.sku', read_only=True)
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    effective_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )
    is_expired = serializers.SerializerMethodField()

    class Meta:
        model = MedicineBatch
        fields = (
            'id',
            'medicine',
            'medicine_name',
            'medicine_sku',
            'branch',
            'branch_name',
            'branch_code',
            'batch_number',
            'expiry_date',
            'price',
            'effective_price',
            'quantity',
            'is_expired',
            'created_at',
            'updated_at',
        )
        read_only_fields = ('id', 'created_at', 'updated_at')

    def get_is_expired(self, obj) -> bool:
        return obj.expiry_date < timezone.localdate()

    def validate_price(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Batch price cannot be negative.')
        return value

    def validate_quantity(self, value):
        if value < 0:
            raise serializers.ValidationError('Quantity cannot be negative.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        branch = attrs.get('branch', getattr(self.instance, 'branch', None))
        if request and branch and not request.user.has_branch_access(branch.id):
            raise serializers.ValidationError(
                {'branch': 'You do not have permission to manage inventory for this branch.'}
            )
        if self.instance is not None and 'quantity' in attrs:
            raise serializers.ValidationError(
                {'quantity': 'Use the adjust endpoint to modify batch stock quantity.'}
            )
        return attrs

    def create(self, validated_data):
        request = self.context['request']
        return create_batch_with_stock(
            medicine=validated_data['medicine'],
            branch=validated_data['branch'],
            batch_number=validated_data['batch_number'],
            expiry_date=validated_data['expiry_date'],
            price=validated_data.get('price'),
            quantity=validated_data.get('quantity', 0),
            performed_by=request.user,
        )


class StockAdjustmentSerializer(serializers.Serializer):
    """Serializer for adding or deducting stock on an existing batch."""

    ALLOWED_TYPES = (
        StockMovement.MovementType.RESTOCK,
        StockMovement.MovementType.PURCHASE,
        StockMovement.MovementType.ADJUSTMENT_IN,
        StockMovement.MovementType.ADJUSTMENT_OUT,
        StockMovement.MovementType.RETURN,
        StockMovement.MovementType.DAMAGED,
        StockMovement.MovementType.EXPIRED,
    )
    OUTFLOW_TYPES = (
        StockMovement.MovementType.ADJUSTMENT_OUT,
        StockMovement.MovementType.DAMAGED,
        StockMovement.MovementType.EXPIRED,
    )
    REASON_REQUIRED_TYPES = (
        StockMovement.MovementType.DAMAGED,
        StockMovement.MovementType.EXPIRED,
    )

    movement_type = serializers.ChoiceField(choices=ALLOWED_TYPES)
    quantity = serializers.IntegerField(min_value=1)
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default='')

    def validate(self, attrs):
        movement_type = attrs['movement_type']
        if (
            movement_type in self.REASON_REQUIRED_TYPES
            and not attrs.get('reason', '').strip()
        ):
            raise serializers.ValidationError(
                {'reason': 'A reason is required for damaged or expired stock.'}
            )
        return attrs

    def get_signed_quantity_change(self) -> int:
        qty = self.validated_data['quantity']
        movement_type = self.validated_data['movement_type']
        if movement_type in self.OUTFLOW_TYPES:
            return -qty
        return qty


class StockMovementSerializer(serializers.ModelSerializer):
    """Read-only serializer for stock movement audit logs."""

    medicine_name = serializers.CharField(source='medicine.name', read_only=True)
    branch_code = serializers.CharField(source='branch.code', read_only=True)
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)
    performed_by_username = serializers.CharField(
        source='performed_by.username',
        read_only=True,
    )

    class Meta:
        model = StockMovement
        fields = (
            'id',
            'branch',
            'branch_code',
            'medicine',
            'medicine_name',
            'batch',
            'batch_number',
            'movement_type',
            'quantity_change',
            'previous_quantity',
            'new_quantity',
            'reason',
            'reference_type',
            'reference_id',
            'performed_by',
            'performed_by_username',
            'created_at',
        )
        read_only_fields = fields
