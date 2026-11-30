from django.contrib.auth import get_user_model
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .permissions import IsAdminRole
from .serializers import (
    AssignBranchesSerializer,
    CustomTokenObtainPairSerializer,
    LogoutSerializer,
    UserCreateUpdateSerializer,
    UserSerializer,
)

User = get_user_model()


@extend_schema(tags=['Authentication'], summary='Obtain JWT access and refresh tokens')
class LoginView(TokenObtainPairView):
    """Authenticate with username and password to receive JWT tokens."""

    permission_classes = [permissions.AllowAny]
    serializer_class = CustomTokenObtainPairSerializer


@extend_schema(tags=['Authentication'], summary='Refresh JWT access token')
class RefreshTokenView(TokenRefreshView):
    """Refresh an expired access token using a valid refresh token."""

    permission_classes = [permissions.AllowAny]


@extend_schema(
    tags=['Authentication'],
    summary='Logout by blacklisting refresh token',
    request=LogoutSerializer,
    responses={205: None},
)
class LogoutView(APIView):
    """Blacklist the provided refresh token."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token = RefreshToken(serializer.validated_data['refresh'])
            token.blacklist()
        except TokenError:
            return Response(
                {'detail': 'Invalid or expired refresh token.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_205_RESET_CONTENT)


@extend_schema(tags=['Authentication'], summary='Get current authenticated user profile')
class MeView(generics.RetrieveAPIView):
    """Return the authenticated user's profile, role, and assigned branches."""

    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


@extend_schema_view(
    list=extend_schema(tags=['Users'], summary='List users'),
    retrieve=extend_schema(tags=['Users'], summary='Retrieve a user'),
    create=extend_schema(tags=['Users'], summary='Create a user'),
    update=extend_schema(tags=['Users'], summary='Update a user'),
    partial_update=extend_schema(tags=['Users'], summary='Partially update a user'),
    destroy=extend_schema(tags=['Users'], summary='Delete a user'),
)
class UserViewSet(viewsets.ModelViewSet):
    """Manage users and their branch assignments."""

    permission_classes = [IsAdminRole]
    queryset = User.objects.all()

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return User.objects.none()
        user = self.request.user
        qs = User.objects.prefetch_related('branches')
        if user.is_super_admin:
            return qs
        branch_ids = user.branches.values_list('id', flat=True)
        return qs.filter(
            role=User.Role.STAFF,
            branches__in=branch_ids,
        ).distinct()

    def get_serializer_class(self):
        if self.action in ('create', 'update', 'partial_update'):
            return UserCreateUpdateSerializer
        return UserSerializer

    def perform_destroy(self, instance):
        if instance == self.request.user:
            raise PermissionDenied('You cannot delete your own account.')
        super().perform_destroy(instance)

    @extend_schema(
        tags=['Users'],
        summary='Assign branches to a user',
        request=AssignBranchesSerializer,
        responses={200: UserSerializer},
    )
    @action(detail=True, methods=['post'], url_path='assign-branches')
    def assign_branches(self, request, pk=None):
        target_user = self.get_object()
        if not request.user.is_super_admin and target_user.role != User.Role.STAFF:
            raise PermissionDenied('Branch Admins can only assign branches to Staff users.')
        serializer = AssignBranchesSerializer(
            data=request.data,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        target_user.branches.set(serializer.validated_data['branch_ids'])
        return Response(UserSerializer(target_user).data, status=status.HTTP_200_OK)
