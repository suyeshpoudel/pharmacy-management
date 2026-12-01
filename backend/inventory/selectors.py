from .models import MedicineBatch, StockMovement


def batches_visible_to(user, queryset=None):
    """Return only batches the user is authorized to see."""
    qs = queryset if queryset is not None else MedicineBatch.objects.all()
    if user.is_super_admin:
        return qs
    return qs.filter(branch__in=user.branches.all())


def stock_movements_visible_to(user, queryset=None):
    """Return only stock movements belonging to the user's branches."""
    qs = queryset if queryset is not None else StockMovement.objects.all()
    if user.is_super_admin:
        return qs
    return qs.filter(branch__in=user.branches.all())
