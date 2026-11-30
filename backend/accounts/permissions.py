from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsSuperAdmin(BasePermission):
    """Allow access only to Super Admin users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_super_admin
        )


class IsSuperAdminOrReadOnly(BasePermission):
    """Allow full access to Super Admin, read-only to authenticated users."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_super_admin


class IsAdminRole(BasePermission):
    """Allow access only to Super Admin or Branch Admin users."""

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.is_super_admin or request.user.is_branch_admin)
        )


class IsAdminRoleOrReadOnly(BasePermission):
    """Allow write access to Super Admin / Branch Admin, read-only to Staff."""

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.is_super_admin or request.user.is_branch_admin


class HasBranchAccess(BasePermission):
    """Object-level permission ensuring user belongs to the object's branch."""

    def has_object_permission(self, request, view, obj):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if user.is_super_admin:
            return True
        branch_id = getattr(obj, 'branch_id', None)
        if branch_id is None and hasattr(obj, 'id') and obj.__class__.__name__ == 'Branch':
            branch_id = obj.id
        if branch_id is None:
            return False
        return user.has_branch_access(branch_id)
