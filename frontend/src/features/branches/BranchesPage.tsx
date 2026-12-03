import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { branchesApi } from '../../api/branches';
import { usersApi } from '../../api/users';
import { fetchAllPages } from '../../api/utils';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableViewport } from '../../components/ui/TableViewport';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { useToast } from '../../components/ui/useToast';
import { useDebounce } from '../../hooks/useDebounce';
import { extractApiError, formatDate } from '../../lib/format';
import type { Branch } from '../../types';
import { BranchDetailModal } from './BranchDetailModal';
import { BranchFormModal } from './BranchFormModal';

const PAGE_SIZE = 10;

export function BranchesPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);

  const [formOpen, setFormOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [detailBranch, setDetailBranch] = useState<Branch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Branch | null>(null);

  const branchesQuery = useQuery({
    queryKey: ['branches', 'all'],
    queryFn: () => fetchAllPages((pageNumber) => branchesApi.list(pageNumber)),
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'all'],
    queryFn: () => fetchAllPages((pageNumber) => usersApi.list(pageNumber)),
  });

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    const branches = branchesQuery.data ?? [];
    if (!term) return branches;
    return branches.filter(
      (branch) =>
        branch.name.toLowerCase().includes(term) ||
        branch.code.toLowerCase().includes(term) ||
        branch.address.toLowerCase().includes(term) ||
        branch.email.toLowerCase().includes(term) ||
        branch.phone.toLowerCase().includes(term)
    );
  }, [branchesQuery.data, debouncedSearch]);

  const totalItems = filtered.length;
  const totalPages = Math.max(Math.ceil(totalItems / PAGE_SIZE), 1);
  const currentPage = Math.min(page, totalPages);
  const branches = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const users = usersQuery.data ?? [];

  const deleteMutation = useMutation({
    mutationFn: (id: number) => branchesApi.remove(id),
    onSuccess: () => {
      toast.success('Branch deleted.');
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const openCreate = () => {
    setEditingBranch(null);
    setFormOpen(true);
  };

  const openEdit = (branch: Branch) => {
    setDetailBranch(null);
    setEditingBranch(branch);
    setFormOpen(true);
  };

  const teamCount = (branch: Branch) =>
    users.filter((user) => user.branches.some((item) => item.id === branch.id)).length;

  return (
    <div>
      <PageHeader
        title="Branches"
        description="Manage pharmacy locations, contact details, and branch status."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Create branch
          </Button>
        }
      />

      <Card>
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              aria-label="Search branches"
              placeholder="Search branches by name, code, or address"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          {search ? <Button variant="ghost" onClick={() => { setSearch(''); setPage(1); }}>Clear search</Button> : null}
        </div>

        {branchesQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} />
        ) : branchesQuery.isError ? (
          <ErrorState message={extractApiError(branchesQuery.error)} onRetry={() => void branchesQuery.refetch()} />
        ) : branches.length === 0 ? (
          <EmptyState
            title={debouncedSearch ? 'No branches match your search' : 'No branches yet'}
            description={
              debouncedSearch
                ? 'Try a different name, code, or address.'
                : 'Create your first pharmacy branch to start managing inventory and sales.'
            }
            icon={<Building2 className="h-5 w-5" />}
            action={
              !debouncedSearch ? (
                <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                  Create branch
                </Button>
              ) : null
            }
          />
        ) : (
          <TableViewport label="Branches">
            <table className="w-full min-w-[860px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3 font-medium">Branch</th>
                  <th scope="col" className="px-5 py-3 font-medium">Contact</th>
                  <th scope="col" className="px-5 py-3 font-medium">Address</th>
                  <th scope="col" className="px-5 py-3 font-medium">Team</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                  <th scope="col" className="px-5 py-3 font-medium">Created</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branches.map((branch) => (
                  <tr key={branch.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-900">{branch.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{branch.code}</p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-xs text-slate-700">{branch.phone || '—'}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{branch.email || '—'}</p>
                    </td>
                    <td className="max-w-[220px] px-5 py-3 text-xs text-slate-600">
                      <span className="line-clamp-2">{branch.address}</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{teamCount(branch)}</td>
                    <td className="px-5 py-3">
                      <Badge tone={branch.is_active ? 'emerald' : 'neutral'}>
                        {branch.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(branch.created_at)}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailBranch(branch)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                          aria-label={`View ${branch.name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(branch)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                          aria-label={`Edit ${branch.name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(branch)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${branch.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        )}

        {!branchesQuery.isLoading && !branchesQuery.isError ? (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
          />
        ) : null}
      </Card>

      <BranchFormModal
        open={formOpen}
        branch={editingBranch}
        onClose={() => {
          setFormOpen(false);
          setEditingBranch(null);
        }}
      />

      <BranchDetailModal
        branch={detailBranch}
        users={users}
        onClose={() => setDetailBranch(null)}
        onEdit={openEdit}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete branch"
        message={`Delete "${deleteTarget?.name ?? ''}"? Branches with inventory or sales history cannot be deleted.`}
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
