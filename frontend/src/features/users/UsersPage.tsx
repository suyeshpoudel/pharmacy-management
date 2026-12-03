import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Pencil, Search, Trash2, UserPlus, Users } from 'lucide-react';
import { usersApi } from '../../api/users';
import { fetchAllPages } from '../../api/utils';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input, Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableViewport } from '../../components/ui/TableViewport';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { useToast } from '../../components/ui/useToast';
import { useDebounce } from '../../hooks/useDebounce';
import { extractApiError, formatDate } from '../../lib/format';
import { isSuperAdmin, roleLabel } from '../../lib/permissions';
import type { User, UserRole } from '../../types';
import { useAuth } from '../auth/useAuth';
import { UserFormModal } from './UserFormModal';

const PAGE_SIZE = 10;

function roleTone(role: UserRole): 'violet' | 'sky' | 'neutral' {
  if (role === 'SUPER_ADMIN') return 'violet';
  if (role === 'BRANCH_ADMIN') return 'sky';
  return 'neutral';
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const superAdmin = isSuperAdmin(currentUser);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', 'all'],
    queryFn: () => fetchAllPages((pageNumber) => usersApi.list(pageNumber)),
  });

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    return (usersQuery.data ?? []).filter((item) => {
      if (roleFilter && item.role !== roleFilter) return false;
      if (statusFilter === 'active' && !item.is_active) return false;
      if (statusFilter === 'inactive' && item.is_active) return false;
      if (!term) return true;
      return (
        item.username.toLowerCase().includes(term) ||
        item.email.toLowerCase().includes(term) ||
        item.first_name.toLowerCase().includes(term) ||
        item.last_name.toLowerCase().includes(term) ||
        item.branches.some((branch) => branch.name.toLowerCase().includes(term))
      );
    });
  }, [usersQuery.data, debouncedSearch, roleFilter, statusFilter]);

  const totalItems = filtered.length;
  const totalPages = Math.max(Math.ceil(totalItems / PAGE_SIZE), 1);
  const currentPage = Math.min(page, totalPages);
  const users = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const hasFilters = Boolean(debouncedSearch || roleFilter || statusFilter);

  const deleteMutation = useMutation({
    mutationFn: (id: number) => usersApi.remove(id),
    onSuccess: () => {
      toast.success('User deleted.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const toggleMutation = useMutation({
    mutationFn: (target: User) => usersApi.update(target.id, { is_active: !target.is_active }),
    onSuccess: (updated) => {
      toast.success(updated.is_active ? 'User activated.' : 'User deactivated.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const openCreate = () => {
    setEditingUser(null);
    setFormOpen(true);
  };

  const openEdit = (target: User) => {
    setEditingUser(target);
    setFormOpen(true);
  };

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('');
    setStatusFilter('');
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Users"
        description="Manage team accounts, roles, and branch access. Backend permissions remain authoritative."
        actions={
          <>
            {superAdmin ? <Link to="/profile" className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Review role requests</Link> : null}
            <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={openCreate}>Create user</Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              aria-label="Search users"
              placeholder="Search users by name, email, or branch"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          {superAdmin ? (
            <Select
              className="lg:w-44"
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All roles</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="BRANCH_ADMIN">Branch Admin</option>
              <option value="STAFF">Staff</option>
            </Select>
          ) : null}
          <Select
            className="lg:w-40"
            aria-label="Filter users by status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Clear
            </button>
          ) : null}
        </div>

        {usersQuery.isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : usersQuery.isError ? (
          <ErrorState message={extractApiError(usersQuery.error)} onRetry={() => void usersQuery.refetch()} />
        ) : users.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No users match your filters' : 'No users yet'}
            description={
              hasFilters
                ? 'Try a different name, role, or status.'
                : 'Create a team account and assign branch access.'
            }
            icon={<Users className="h-5 w-5" />}
            action={
              !hasFilters ? (
                <Button leftIcon={<UserPlus className="h-4 w-4" />} onClick={openCreate}>
                  Create user
                </Button>
              ) : null
            }
          />
        ) : (
          <TableViewport label="Users">
            <table className="w-full min-w-[880px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3 font-medium">User</th>
                  <th scope="col" className="px-5 py-3 font-medium">Role</th>
                  <th scope="col" className="px-5 py-3 font-medium">Branches</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                  <th scope="col" className="px-5 py-3 font-medium">Joined</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((item) => {
                  const isSelf = item.id === currentUser?.id;
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="text-xs font-semibold text-slate-900">
                          {`${item.first_name} ${item.last_name}`.trim() || item.username}
                          {isSelf ? <span className="ml-1 text-[10px] text-emerald-600">(you)</span> : null}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {item.username} · {item.email}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={roleTone(item.role)}>{roleLabel(item.role)}</Badge>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1">
                          {item.branches.length === 0 ? (
                            <span className="text-[11px] text-slate-400">All branches</span>
                          ) : (
                            <>
                              {item.branches.slice(0, 2).map((branch) => (
                                <Badge key={branch.id} tone="neutral">
                                  {branch.code}
                                </Badge>
                              ))}
                              {item.branches.length > 2 ? (
                                <Badge tone="neutral">+{item.branches.length - 2}</Badge>
                              ) : null}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={item.is_active ? 'emerald' : 'rose'}>
                          {item.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(item.date_joined)}</td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => toggleMutation.mutate(item)}
                            disabled={isSelf || toggleMutation.isPending}
                            className={
                              item.is_active
                                ? 'rounded-md p-1.5 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40'
                                : 'rounded-md p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-40'
                            }
                            aria-label={item.is_active ? `Deactivate ${item.username}` : `Activate ${item.username}`}
                            title={item.is_active ? 'Deactivate user' : 'Activate user'}
                          >
                            {item.is_active ? <Ban className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                            aria-label={`Edit ${item.username}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            disabled={isSelf}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                            aria-label={`Delete ${item.username}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableViewport>
        )}

        {!usersQuery.isLoading && !usersQuery.isError ? (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
          />
        ) : null}
      </Card>

      <UserFormModal
        open={formOpen}
        user={editingUser}
        onClose={() => {
          setFormOpen(false);
          setEditingUser(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete user"
        message={`Delete "${deleteTarget?.username ?? ''}"? This action cannot be undone.`}
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
