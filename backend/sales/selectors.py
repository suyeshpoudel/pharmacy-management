from .models import SaleInvoice


def invoices_visible_to(user, queryset=None):
    """Return only invoices for branches the user is authorized to access."""
    qs = queryset if queryset is not None else SaleInvoice.objects.all()
    if user.is_super_admin:
        return qs
    return qs.filter(branch__in=user.branches.all())
