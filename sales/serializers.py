from decimal import Decimal

from rest_framework import serializers

from branches.models import Branch
from inventory.models import Medicine, MedicineBatch

from .models import SaleInvoice, SaleItem


class SaleItemReadSerializer(serializers.ModelSerializer):
    """Read-only serializer for sale line items."""

    medicine_name = serializers.CharField(source='medicine.name', read_only=True)
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True)

    class Meta:
        model = SaleItem
        fields = (
            'id',
            'medicine',
            'medicine_name',
            'batch',
            'batch_number',
            'quantity',
            'unit_price',
            'line_total',
        )
        read_only_fields = fields


class SaleItemCreateSerializer(serializers.Serializer):
    """Input serializer for a single medicine line item in a sale."""

    medicine = serializers.PrimaryKeyRelatedField(queryset=Medicine.objects.all())
    batch = serializers.PrimaryKeyRelatedField(
        queryset=MedicineBatch.objects.all(),
        required=False,
        allow_null=True,
    )
    quantity = serializers.IntegerField(min_value=1)


class SaleInvoiceSerializer(serializers.ModelSerializer):
    """Read-only serializer for a completed sales invoice."""

    branch_code = serializers.CharField(source='branch.code', read_only=True)
    branch_name = serializers.CharField(source='branch.name', read_only=True)
    sold_by_username = serializers.CharField(source='sold_by.username', read_only=True)
    items = SaleItemReadSerializer(many=True, read_only=True)

    class Meta:
        model = SaleInvoice
        fields = (
            'id',
            'invoice_number',
            'branch',
            'branch_code',
            'branch_name',
            'sold_by',
            'sold_by_username',
            'customer_name',
            'customer_phone',
            'subtotal',
            'discount_amount',
            'total_amount',
            'idempotency_key',
            'items',
            'created_at',
        )
        read_only_fields = fields


class SaleInvoiceCreateSerializer(serializers.Serializer):
    """Input serializer for creating a sales invoice."""

    branch = serializers.PrimaryKeyRelatedField(queryset=Branch.objects.all())
    customer_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    customer_phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default='')
    discount_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
        default=Decimal('0.00'),
        min_value=Decimal('0.00'),
    )
    idempotency_key = serializers.CharField(
        max_length=128,
        required=False,
        allow_blank=True,
        allow_null=True,
        default=None,
    )
    items = SaleItemCreateSerializer(many=True, allow_empty=False)
