import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from audit.mixins import AuditLogMixin
from audit.models import AuditLog
from audit.services import model_snapshot, record_audit

from .permissions import IsAdminRole
from .serializers import (
    AssignBranchesSerializer,
    CustomTokenObtainPairSerializer,
    LogoutSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    UserCreateUpdateSerializer,
    UserSerializer, PasswordBoundTokenRefreshSerializer,
    ProfileUsernameSerializer, ChangePasswordSerializer, RoleChangeRequestSerializer,
)
from .models import RoleChangeRequest
from .throttles import LoginRateThrottle, PasswordResetRateThrottle, ProfileCredentialThrottle

User = get_user_model()
logger = logging.getLogger(__name__)


@extend_schema(tags=['Authentication'], summary='Obtain JWT access and refresh tokens')
class LoginView(TokenObtainPairView):
    """Authenticate with username and password to receive JWT tokens."""

    permission_classes = [permissions.AllowAny]
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [LoginRateThrottle]


@extend_schema(tags=['Authentication'], summary='Refresh JWT access token')
class RefreshTokenView(TokenRefreshView):
    """Refresh only tokens bound to the current password."""

    permission_classes = [permissions.AllowAny]
    serializer_class = PasswordBoundTokenRefreshSerializer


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


@extend_schema(
    tags=['Authentication'],
    summary='Request a password reset email',
    request=PasswordResetRequestSerializer,
    responses={200: None},
)
class PasswordResetRequestView(APIView):
    """Send a reset token if the email exists. The response never reveals existence."""

    permission_classes = [permissions.AllowAny]
    throttle_classes = [PasswordResetRateThrottle]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user is not None:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            send_mail(
                subject='PharmacyOS password reset',
                message=(
                    'Use the following details to reset your password.\n\n'
                    f'uid: {uid}\ntoken: {token}\n\n'
                    'If you did not request this, ignore this email.'
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
            try:
                with transaction.atomic():
                    record_audit(
                        actor=user,
                        action=AuditLog.Action.PASSWORD_RESET_REQUEST,
                        instance=user,
                        after={'password_reset_requested': True},
                        request=request,
                    )
            except Exception:  # pragma: no cover - auditing must not leak existence
                logger.exception('Failed to write password reset audit event')

        return Response(
            {
                'detail': (
                    'If an account with that email exists, password reset '
                    'instructions have been sent.'
                )
            },
            status=status.HTTP_200_OK,
        )


@extend_schema(
    tags=['Authentication'],
    summary='Confirm a password reset',
    request=PasswordResetConfirmSerializer,
    responses={200: None},
)
class PasswordResetConfirmView(APIView):
    """Validate a reset token and set a new password."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            user_id = force_str(urlsafe_base64_decode(serializer.validated_data['uid']))
            user = User.objects.get(pk=user_id, is_active=True)
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response(
                {'detail': 'Invalid or expired reset token.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not default_token_generator.check_token(
            user, serializer.validated_data['token']
        ):
            return Response(
                {'detail': 'Invalid or expired reset token.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_password = serializer.validated_data['new_password']
        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {'new_password': list(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=['password'])
            record_audit(
                actor=user,
                action=AuditLog.Action.PASSWORD_RESET_CONFIRM,
                instance=user,
                after={'password_changed': True},
                request=request,
            )
        return Response(
            {'detail': 'Password has been reset successfully.'},
            status=status.HTTP_200_OK,
        )


@extend_schema(tags=['Authentication'], summary='Get current authenticated user profile')
class MeView(generics.RetrieveAPIView):
    """Return the authenticated user's profile, role, and assigned branches."""

    serializer_class = UserSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


class ProfileUsernameView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ProfileCredentialThrottle]

    @extend_schema(request=ProfileUsernameSerializer, responses=UserSerializer)
    def patch(self, request):
        serializer = ProfileUsernameSerializer(request.user, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        if 'username' not in serializer.validated_data or 'current_password' not in serializer.validated_data:
            return Response({'detail': 'Username and current password are required.'}, status=400)
        before = model_snapshot(request.user)
        with transaction.atomic():
            user = serializer.save()
            record_audit(actor=user, action=AuditLog.Action.UPDATE, instance=user, before=before, after=model_snapshot(user), reason='Username changed', request=request)
        return Response(UserSerializer(user).data)


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [ProfileCredentialThrottle]

    @extend_schema(request=ChangePasswordSerializer, responses={200: None})
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            request.user.set_password(serializer.validated_data['new_password'])
            request.user.save(update_fields=['password'])
            for token in OutstandingToken.objects.filter(user=request.user):
                BlacklistedToken.objects.get_or_create(token=token)
            record_audit(actor=request.user, action=AuditLog.Action.UPDATE, instance=request.user, after={'password_changed': True}, reason='Password changed', request=request)
        return Response({'detail': 'Password changed. Please sign in again.'})


class RoleChangeRequestListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses=RoleChangeRequestSerializer(many=True))
    def get(self, request):
        queryset = RoleChangeRequest.objects.select_related('user', 'reviewed_by')
        if request.query_params.get('review') == 'pending':
            if not request.user.is_super_admin:
                raise PermissionDenied('Only super administrators can review requests.')
            queryset = queryset.filter(status=RoleChangeRequest.Status.PENDING).exclude(user=request.user)
        else:
            queryset = queryset.filter(user=request.user)
        return Response(RoleChangeRequestSerializer(queryset, many=True).data)

    @extend_schema(request=RoleChangeRequestSerializer, responses={201: RoleChangeRequestSerializer})
    def post(self, request):
        serializer = RoleChangeRequestSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            user = User.objects.select_for_update().get(pk=request.user.pk)
            if RoleChangeRequest.objects.filter(user=user, status=RoleChangeRequest.Status.PENDING).exists():
                return Response({'detail': 'You already have a pending role request.'}, status=400)
            if serializer.validated_data['requested_role'] == user.role:
                return Response({'detail': 'Choose a role different from your current role.'}, status=400)
            item = serializer.save(user=user, original_role=user.role)
            record_audit(actor=user, action=AuditLog.Action.CREATE, instance=item, after=model_snapshot(item), reason='Role change requested', request=request)
        return Response(RoleChangeRequestSerializer(item).data, status=201)


class RoleChangeRequestCancelView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        with transaction.atomic():
            item = generics.get_object_or_404(RoleChangeRequest.objects.select_for_update(), pk=pk, user=request.user)
            if item.status != RoleChangeRequest.Status.PENDING:
                return Response({'detail': 'Only pending requests can be cancelled.'}, status=400)
            before = model_snapshot(item)
            item.status = RoleChangeRequest.Status.CANCELLED
            item.save(update_fields=['status'])
            record_audit(actor=request.user, action=AuditLog.Action.UPDATE, instance=item, before=before, after=model_snapshot(item), reason='Role change request cancelled', request=request)
        return Response(RoleChangeRequestSerializer(item).data)


class RoleChangeRequestReviewView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        if not request.user.is_super_admin:
            raise PermissionDenied('Only super administrators can review requests.')
        decision = request.data.get('decision')
        if decision not in ('approve', 'reject'):
            return Response({'detail': 'Choose approve or reject.'}, status=400)
        with transaction.atomic():
            item = generics.get_object_or_404(RoleChangeRequest.objects.select_for_update(), pk=pk)
            if item.user_id == request.user.pk:
                raise PermissionDenied('You cannot review your own request.')
            if item.status != RoleChangeRequest.Status.PENDING:
                return Response({'detail': 'This request has already been reviewed.'}, status=400)
            user = User.objects.select_for_update().get(pk=item.user_id)
            if decision == 'approve':
                if item.original_role is None or item.original_role != user.role:
                    return Response({'detail': 'The user’s role has changed since this request. Reject it and ask for a new request.'}, status=409)
                if item.requested_role != User.Role.SUPER_ADMIN and not user.branches.exists():
                    return Response({'detail': 'Assign the user to a branch before approving this role.'}, status=400)
                if user.is_superuser and item.requested_role != User.Role.SUPER_ADMIN:
                    return Response({'detail': 'Django superusers cannot be changed to this role here.'}, status=400)
                before = model_snapshot(user)
                user.role = item.requested_role
                user.save(update_fields=['role'])
                record_audit(actor=request.user, action=AuditLog.Action.UPDATE, instance=user, before=before, after=model_snapshot(user), reason='Role change request approved', request=request)
            item.status = RoleChangeRequest.Status.APPROVED if decision == 'approve' else RoleChangeRequest.Status.REJECTED
            item.reviewed_by = request.user
            item.reviewed_at = timezone.now()
            item.save(update_fields=['status', 'reviewed_by', 'reviewed_at'])
            record_audit(actor=request.user, action=AuditLog.Action.UPDATE, instance=item, after=model_snapshot(item), reason='Role change request reviewed', request=request)
        return Response(RoleChangeRequestSerializer(item).data)


@extend_schema_view(
    list=extend_schema(tags=['Users'], summary='List users'),
    retrieve=extend_schema(tags=['Users'], summary='Retrieve a user'),
    create=extend_schema(tags=['Users'], summary='Create a user'),
    update=extend_schema(tags=['Users'], summary='Update a user'),
    partial_update=extend_schema(tags=['Users'], summary='Partially update a user'),
    destroy=extend_schema(tags=['Users'], summary='Delete a user'),
)
class UserViewSet(AuditLogMixin, viewsets.ModelViewSet):
    """Manage users and their branch assignments."""

    permission_classes = [IsAdminRole]
    queryset = User.objects.all()

    @staticmethod
    def audit_branch_resolver(instance):
        return instance.branches.order_by('id').first()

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
        before = model_snapshot(target_user)
        with transaction.atomic():
            target_user.branches.set(serializer.validated_data['branch_ids'])
            target_user.refresh_from_db()
            record_audit(
                actor=request.user,
                action=AuditLog.Action.UPDATE,
                instance=target_user,
                branch=self.resolve_audit_branch(target_user),
                before=before,
                after=model_snapshot(target_user),
                reason='Branch assignment updated',
                request=request,
            )
        return Response(UserSerializer(target_user).data, status=status.HTTP_200_OK)
