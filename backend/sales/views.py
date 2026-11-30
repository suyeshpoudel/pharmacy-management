from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import HasBranchAccess

from .models import SaleInvoice
from .serializers import SaleInvoiceCreateSerializer, SaleInvoiceSerializer
from .services import create_sale_invoice


@extend_schema_view(
    list=extend_schema(tags=['Sales'], summary='List sales invoices'),
    retrieve=extend_schema(tags=['Sales'], summary='Retrieve a sales invoice'),
    create=extend_schema(
        tags=['Sales'],
        summary='Create a sales invoice and deduct stock atomically',
        request=SaleInvoiceCreateSerializer,
        responses={201: SaleInvoiceSerializer, 200: SaleInvoiceSerializer},
    ),
)
class SaleInvoiceViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """Create and view branch-scoped sales invoices."""

    permission_classes = [IsAuthenticated, HasBranchAccess]
    queryset = SaleInvoice.objects.all()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return SaleInvoice.objects.none()
        user = self.request.user
        qs = SaleInvoice.objects.select_related('branch', 'sold_by').prefetch_related(
            'items__medicine',
            'items__batch',
        )
        if not user.is_super_admin:
            qs = qs.filter(branch__in=user.branches.all())

        branch_id = self.request.query_params.get('branch')
        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        return qs

    def get_serializer_class(self):
        if self.action == 'create':
            return SaleInvoiceCreateSerializer
        return SaleInvoiceSerializer

    def create(self, request, *args, **kwargs):
        serializer = SaleInvoiceCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        invoice, created = create_sale_invoice(
            branch=data['branch'],
            sold_by=request.user,
            items_data=data['items'],
            customer_name=data['customer_name'],
            customer_phone=data['customer_phone'],
            discount_amount=data['discount_amount'],
            idempotency_key=data['idempotency_key'],
        )
        out_serializer = SaleInvoiceSerializer(invoice, context={'request': request})
        http_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(out_serializer.data, status=http_status)
