from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import MedicineBatchViewSet, MedicineViewSet, StockMovementViewSet

router = DefaultRouter()
router.register('medicines', MedicineViewSet, basename='medicine')
router.register('inventory/batches', MedicineBatchViewSet, basename='medicine-batch')
router.register('inventory/movements', StockMovementViewSet, basename='stock-movement')

urlpatterns = [
    path('', include(router.urls)),
]
