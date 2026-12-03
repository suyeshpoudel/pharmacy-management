import { Link, useNavigate } from 'react-router-dom';
import { Building2, KeyRound, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { formatDate } from '../../lib/format';
import { isAdmin, isSuperAdmin, roleLabel, userDisplayName, userInitials } from '../../lib/permissions';
import { useAuth } from '../auth/useAuth';

const roleCapabilities = {
  SUPER_ADMIN: [
    'Full access to every branch and system-wide data',
    'Create, edit, and deactivate branches and users',
    'Manage medicine catalog, inventory, and all sales',
  ],
  BRANCH_ADMIN: [
    'Access only assigned branches',
    'Manage branch inventory, medicines, and staff users',
    'View branch-specific sales and invoices',
  ],
  STAFF: [
    'Access assigned branches',
    'View medicines and available inventory',
    'Create sales invoices and view permitted invoices',
  ],
} as const;

export function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (!user) return null;

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Your account, branch access, and role-based workspace permissions."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Profile" description="Account information managed by administrators." />
          <CardContent>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-lg font-semibold text-emerald-700">
                {userInitials(user)}
              </div>
              <div className="min-w-0">
                <p className="text-lg font-semibold text-slate-900">{userDisplayName(user)}</p>
                <p className="text-sm text-slate-500">@{user.username}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge tone="violet">{roleLabel(user.role)}</Badge>
                  <Badge tone={user.is_active ? 'emerald' : 'rose'}>
                    {user.is_active ? 'Active account' : 'Inactive account'}
                  </Badge>
                </div>
              </div>
            </div>

            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Email</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{user.email}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Username</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{user.username}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Joined</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{formatDate(user.date_joined)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-slate-500">Account type</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">
                  {isSuperAdmin(user) ? 'System administrator' : isAdmin(user) ? 'Branch administrator' : 'Pharmacy staff'}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <KeyRound className="mt-0.5 h-4 w-4 text-slate-400" />
                <p className="text-xs text-slate-600">
                  Manage your username and password from your profile.
                </p>
              </div>
              <Link to="/profile" className="shrink-0 text-xs font-semibold text-emerald-700 hover:underline">Open profile</Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Branch access" description="Branches available to your account." />
          <CardContent>
            {isSuperAdmin(user) ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3">
                <div className="flex items-center gap-2 text-emerald-800">
                  <ShieldCheck className="h-4 w-4" />
                  <p className="text-xs font-semibold">System-wide access</p>
                </div>
                <p className="mt-1 text-[11px] text-emerald-700">
                  You can view and manage every pharmacy branch.
                </p>
              </div>
            ) : user.branches.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                No branches assigned. Contact an administrator.
              </p>
            ) : (
              <ul className="space-y-2">
                {user.branches.map((branch) => (
                  <li key={branch.id} className="rounded-lg border border-slate-200 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{branch.name}</p>
                        <p className="text-[11px] text-slate-500">{branch.code}</p>
                      </div>
                      <Badge tone={branch.is_active ? 'emerald' : 'neutral'}>
                        {branch.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">{branch.address}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Workspace permissions" description={`What ${roleLabel(user.role)} accounts can do.`} />
          <CardContent>
            <ul className="space-y-2">
              {roleCapabilities[user.role].map((capability) => (
                <li key={capability} className="flex items-start gap-2 text-sm text-slate-700">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  {capability}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              Frontend checks improve the experience, but the Django REST API enforces all permissions.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Session" description="Authentication and sign out." />
          <CardContent className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <UserRound className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs font-medium text-slate-900">JWT session active</p>
                <p className="text-[11px] text-slate-500">Tokens refresh automatically while you work.</p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <Building2 className="mt-0.5 h-4 w-4 text-slate-400" />
              <div>
                <p className="text-xs font-medium text-slate-900">API base URL</p>
                <p className="break-all text-[11px] text-slate-500">
                  {import.meta.env.VITE_API_BASE_URL || '/api'}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full"
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={handleLogout}
            >
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
