from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class LoginRateThrottle(AnonRateThrottle):
    """Slow down credential-stuffing attempts by client IP."""

    scope = 'login'


class BillingRateThrottle(UserRateThrottle):
    """Limit invoice creation per authenticated user."""

    scope = 'billing'


class PasswordResetRateThrottle(AnonRateThrottle):
    """Limit password reset requests per client IP."""

    scope = 'password_reset'
