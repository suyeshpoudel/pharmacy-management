from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from branches.models import Branch
from branches.serializers import BranchSerializer

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """Read-only representation of a user and their assigned branches."""

    branches = BranchSerializer(many=True, read_only=True)
    branch_ids = serializers.PrimaryKeyRelatedField(
        source='branches',
        many=True,
        read_only=True,
    )

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'role',
            'is_active',
            'branches',
            'branch_ids',
            'date_joined',
        )
        read_only_fields = fields


class UserCreateUpdateSerializer(serializers.ModelSerializer):
    """Create or update users with role and branch validation."""

    password = serializers.CharField(write_only=True, min_length=8, required=False)
    branch_ids = serializers.PrimaryKeyRelatedField(
        source='branches',
        queryset=Branch.objects.all(),
        many=True,
        required=False,
    )

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'password',
            'first_name',
            'last_name',
            'role',
            'is_active',
            'branch_ids',
        )
        read_only_fields = ('id',)

    def validate(self, attrs):
        request = self.context.get('request')
        actor = getattr(request, 'user', None)

        if self.instance is None and not attrs.get('password'):
            raise serializers.ValidationError({'password': 'Password is required when creating a user.'})

        role = attrs.get('role', getattr(self.instance, 'role', User.Role.STAFF))
        branches = attrs.get('branches')

        if actor and not actor.is_super_admin:
            if role != User.Role.STAFF:
                raise serializers.ValidationError(
                    {'role': 'Branch Admins can only create or manage Staff users.'}
                )
            if branches is not None:
                actor_branch_ids = set(actor.branches.values_list('id', flat=True))
                requested_ids = {b.id for b in branches}
                if not requested_ids.issubset(actor_branch_ids):
                    raise serializers.ValidationError(
                        {'branch_ids': 'You can only assign users to branches you are authorized for.'}
                    )
            elif self.instance is None:
                raise serializers.ValidationError(
                    {'branch_ids': 'At least one authorized branch must be assigned.'}
                )

        if role != User.Role.SUPER_ADMIN and branches is not None and len(branches) == 0:
            raise serializers.ValidationError(
                {'branch_ids': 'Non-Super Admin users should be assigned to at least one branch.'}
            )

        return attrs

    def create(self, validated_data):
        branches = validated_data.pop('branches', [])
        password = validated_data.pop('password')
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        if branches:
            user.branches.set(branches)
        return user

    def update(self, instance, validated_data):
        branches = validated_data.pop('branches', None)
        password = validated_data.pop('password', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        if password:
            instance.set_password(password)
        instance.save()
        if branches is not None:
            instance.branches.set(branches)
        return instance


class AssignBranchesSerializer(serializers.Serializer):
    """Serializer for assigning branches to a user."""

    branch_ids = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(),
        many=True,
    )

    def validate_branch_ids(self, branches):
        request = self.context.get('request')
        actor = getattr(request, 'user', None)
        if actor and not actor.is_super_admin:
            actor_branch_ids = set(actor.branches.values_list('id', flat=True))
            requested_ids = {b.id for b in branches}
            if not requested_ids.issubset(actor_branch_ids):
                raise serializers.ValidationError(
                    'You can only assign branches that you are authorized for.'
                )
        return branches


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Include user role and authorized branch IDs in JWT login response."""

    def validate(self, attrs):
        data = super().validate(attrs)
        data['user'] = UserSerializer(self.user).data
        return data


class LogoutSerializer(serializers.Serializer):
    """Serializer for blacklisting a refresh token on logout."""

    refresh = serializers.CharField()


class PasswordResetRequestSerializer(serializers.Serializer):
    """Request a password reset for an email address."""

    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Confirm a password reset using a Django-generated token."""

    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=8)
