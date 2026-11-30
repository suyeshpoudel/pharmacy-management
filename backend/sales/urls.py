from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import SaleInvoiceViewSet

router = DefaultRouter()
router.register('', SaleInvoiceViewSet, basename='sale-invoice')

urlpatterns = [
    path('', include(router.urls)),
]
