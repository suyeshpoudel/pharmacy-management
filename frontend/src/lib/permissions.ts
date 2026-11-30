import type { User, UserRole } from '../types';

export function isSuperAdmin(user: User | null): boolean {
  return user?.role === 'SUPER_ADMIN';
}

export function isBranchAdmin(user: User | null): boolean {
  return user?.role === 'BRANCH_ADMIN';
}

export function isAdmin(user: User | null): boolean {
  return isSuperAdmin(user) || isBranchAdmin(user);
}

export function canManageMedicines(user: User | null): boolean {
  return isAdmin(user);
}

export function canManageInventory(user: User | null): boolean {
  return isAdmin(user);
}

export function roleLabel(role: UserRole | string): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'Super Admin';
    case 'BRANCH_ADMIN':
      return 'Branch Admin';
    case 'STAFF':
      return 'Staff';
    default:
      return role;
  }
}

export function userDisplayName(user: User | null): string {
  if (!user) return 'Unknown user';
  const name = `${user.first_name} ${user.last_name}`.trim();
  return name || user.username;
}

export function userInitials(user: User | null): string {
  if (!user) return '?';
  const name = userDisplayName(user);
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
