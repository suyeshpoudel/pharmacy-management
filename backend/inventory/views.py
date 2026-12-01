from django.db.models.deletion import ProtectedError
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import HasBranchAccess, IsAdminRole, IsAdminRoleOrReadOnly
from audit.mixins import AuditLogMixin

from .models import Medicine, MedicineBatch, StockMovement
from .selectors import batches_visible_to, stock_movements_visible_to
from .serializers import (
    MedicineBatchSerializer,
    MedicineSerializer,
    StockAdjustmentSerializer,
    StockMovementSerializer,
)
from .services import adjust_batch_stock


@extend_schema_view(
    list=extend_schema(tags=['Medicines'], summary='List medicines'),
    retrieve=extend_schema(tags=['Medicines'], summary='Retrieve a medicine'),
    create=extend_schema(tags=['Medicines'], summary='Add a medicine (Admin)'),
    update=extend_schema(tags=['Medicines'], summary='Update a medicine (Admin)'),
    partial_update=extend_schema(tags=['Medicines'], summary='Partially update a medicine (Admin)'),
    destroy=extend_schema(tags=['Medicines'], summary='Delete a medicine (Admin)'),
)
class MedicineViewSet(AuditLogMixin, viewsets.ModelViewSet):
    """Manage medicine catalog entries."""

    serializer_class = MedicineSerializer
    permission_classes = [IsAdminRoleOrReadOnly]

    def get_queryset(self):
        qs = Medicine.objects.prefetch_related('batches')
        category = self.request.query_params.get('category')
        search = self.request.query_params.get('search')
        if category:
            qs = qs.filter(category__iexact=category)
        if search:
            qs = qs.filter(name__icontains=search)
        return qs

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError:
            raise ValidationError(
                {'detail': 'Cannot delete medicine with existing batches or sales history.'}
            )


@extend_schema_view(
    list=extend_schema(tags=['Inventory'], summary='List branch medicine batches'),
    retrieve=extend_schema(tags=['Inventory'], summary='Retrieve a medicine batch'),
    create=extend_schema(tags=['Inventory'], summary='Create a branch medicine batch (Admin)'),
    update=extend_schema(tags=['Inventory'], summary='Update batch metadata (Admin)'),
    partial_update=extend_schema(tags=['Inventory'], summary='Partially update batch metadata (Admin)'),
    destroy=extend_schema(tags=['Inventory'], summary='Delete an empty batch (Admin)'),
)
class MedicineBatchViewSet(AuditLogMixin, viewsets.ModelViewSet):
    """Manage branch-specific medicine batches and stock adjustments."""

    serializer_class = MedicineBatchSerializer
    permission_classes = [IsAdminRoleOrReadOnly, HasBranchAccess]
    queryset = MedicineBatch.objects.all()
    audit_create = False  # create_batch_with_stock records the audit event.

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return MedicineBatch.objects.none()
        user = self.request.user
        qs = batches_visible_to(
            user,
            MedicineBatch.objects.select_related('medicine', 'branch'),
        )

        branch_id = self.request.query_params.get('branch')
        medicine_id = self.request.query_params.get('medicine')
        exclude_expired = self.request.query_params.get('exclude_expired')

        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if medicine_id:
            qs = qs.filter(medicine_id=medicine_id)
        if exclude_expired in ('true', '1', 'yes'):
            qs = qs.filter(expiry_date__gte=timezone.localdate())
        return qs

    def perform_destroy(self, instance):
        try:
            super().perform_destroy(instance)
        except ProtectedError:
            raise ValidationError(
                {'detail': 'Cannot delete batch with existing stock movements or sales.'}
            )

    @extend_schema(
        tags=['Inventory'],
        summary='Adjust stock for a medicine batch (Admin)',
        request=StockAdjustmentSerializer,
        responses={200: MedicineBatchSerializer},
    )
    @action(
        detail=True,
        methods=['post'],
        url_path='adjust',
        permission_classes=[IsAdminRole, HasBranchAccess],
    )
    def adjust_stock(self, request, pk=None):
        batch = self.get_object()
        serializer = StockAdjustmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated_batch = adjust_batch_stock(
            batch_id=batch.id,
            quantity_change=serializer.get_signed_quantity_change(),
            movement_type=serializer.validated_data['movement_type'],
            performed_by=request.user,
            reason=serializer.validated_data['reason'],
        )
        return Response(
            MedicineBatchSerializer(updated_batch, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )


@extend_schema_view(
    list=extend_schema(tags=['Inventory'], summary='List stock movement audit logs'),
    retrieve=extend_schema(tags=['Inventory'], summary='Retrieve a stock movement'),
)
class StockMovementViewSet(viewsets.ReadOnlyModelViewSet):
    """Read-only view of branch-scoped stock movement history."""

    serializer_class = StockMovementSerializer
    permission_classes = [IsAuthenticated, HasBranchAccess]
    queryset = StockMovement.objects.all()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return StockMovement.objects.none()
        user = self.request.user
        qs = stock_movements_visible_to(
            user,
            StockMovement.objects.select_related(
                'branch', 'medicine', 'batch', 'performed_by'
            ),
        )

        branch_id = self.request.query_params.get('branch')
        medicine_id = self.request.query_params.get('medicine')
        batch_id = self.request.query_params.get('batch')
        movement_type = self.request.query_params.get('movement_type')

        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        if medicine_id:
            qs = qs.filter(medicine_id=medicine_id)
        if batch_id:
            qs = qs.filter(batch_id=batch_id)
        if movement_type:
            qs = qs.filter(movement_type=movement_type)
        return qs
