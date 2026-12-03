from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    LoginView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RefreshTokenView,
    UserViewSet, ProfileUsernameView, ChangePasswordView, RoleChangeRequestListView, RoleChangeRequestReviewView, RoleChangeRequestCancelView,
)

router = DefaultRouter()
router.register('users', UserViewSet, basename='user')

urlpatterns = [
    path('auth/login/', LoginView.as_view(), name='auth-login'),
    path('auth/refresh/', RefreshTokenView.as_view(), name='auth-refresh'),
    path('auth/logout/', LogoutView.as_view(), name='auth-logout'),
    path('auth/password-reset/', PasswordResetRequestView.as_view(), name='auth-password-reset'),
    path(
        'auth/password-reset/confirm/',
        PasswordResetConfirmView.as_view(),
        name='auth-password-reset-confirm',
    ),
    path('auth/me/', MeView.as_view(), name='auth-me'),
    path('auth/me/username/', ProfileUsernameView.as_view(), name='profile-username'),
    path('auth/me/password/', ChangePasswordView.as_view(), name='profile-password'),
    path('role-requests/', RoleChangeRequestListView.as_view(), name='role-requests'),
    path('role-requests/<int:pk>/cancel/', RoleChangeRequestCancelView.as_view(), name='role-request-cancel'),
    path('role-requests/<int:pk>/review/', RoleChangeRequestReviewView.as_view(), name='role-request-review'),
    path('', include(router.urls)),
]
