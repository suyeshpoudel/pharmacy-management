from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from accounts.permissions import HasBranchAccess
from accounts.throttles import BillingRateThrottle

from .models import SaleInvoice
from .selectors import invoices_visible_to
from .serializers import SaleInvoiceCreateSerializer, SaleInvoiceSerializer
from .services import create_sale_invoice

IDEMPOTENCY_HEADER = OpenApiParameter(
    name='Idempotency-Key',
    type=OpenApiTypes.STR,
    location=OpenApiParameter.HEADER,
    required=False,
    description=(
        'Client-generated unique key. Retrying with the same key returns the '
        'original invoice instead of deducting stock twice.'
    ),
)


@extend_schema_view(
    list=extend_schema(tags=['Sales'], summary='List sales invoices'),
    retrieve=extend_schema(tags=['Sales'], summary='Retrieve a sales invoice'),
    create=extend_schema(
        tags=['Sales'],
        summary='Create a sales invoice and deduct stock atomically',
        request=SaleInvoiceCreateSerializer,
        responses={201: SaleInvoiceSerializer, 200: SaleInvoiceSerializer},
        parameters=[IDEMPOTENCY_HEADER],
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
        qs = invoices_visible_to(
            self.request.user,
            SaleInvoice.objects.select_related('branch', 'sold_by').prefetch_related(
                'items__medicine',
                'items__batch',
            ),
        )

        branch_id = self.request.query_params.get('branch')
        if branch_id:
            qs = qs.filter(branch_id=branch_id)
        return qs

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.action == 'create':
            throttles.append(BillingRateThrottle())
        return throttles

    def get_serializer_class(self):
        if self.action == 'create':
            return SaleInvoiceCreateSerializer
        return SaleInvoiceSerializer

    def create(self, request, *args, **kwargs):
        serializer = SaleInvoiceCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        header_key = request.headers.get('Idempotency-Key')
        if header_key is not None and len(header_key.strip()) > 128:
            raise ValidationError(
                {'Idempotency-Key': 'Idempotency-Key must be at most 128 characters.'}
            )
        idempotency_key = (
            (header_key if header_key is not None else data.get('idempotency_key'))
            or ''
        ).strip() or None

        invoice, created = create_sale_invoice(
            branch=data['branch'],
            sold_by=request.user,
            items_data=data['items'],
            customer_name=data['customer_name'],
            customer_phone=data['customer_phone'],
            discount_amount=data['discount_amount'],
            idempotency_key=idempotency_key,
        )
        out_serializer = SaleInvoiceSerializer(invoice, context={'request': request})
        http_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        response = Response(out_serializer.data, status=http_status)
        if idempotency_key:
            response['Idempotency-Key'] = idempotency_key
            if not created:
                response['Idempotency-Replayed'] = 'true'
        return response
