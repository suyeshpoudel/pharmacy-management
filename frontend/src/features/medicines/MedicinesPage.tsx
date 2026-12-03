import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { medicinesApi } from '../../api/medicines';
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
import { extractApiError, formatCurrency, formatDate } from '../../lib/format';
import { canManageMedicines } from '../../lib/permissions';
import { useAuth } from '../auth/useAuth';
import { MedicineDetailModal } from './MedicineDetailModal';
import { MedicineFormModal } from './MedicineFormModal';
import type { Medicine } from '../../types';

const PAGE_SIZE = 20;

export function MedicinesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const canManage = canManageMedicines(user);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const debouncedSearch = useDebounce(search);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);
  const [detailMedicine, setDetailMedicine] = useState<Medicine | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Medicine | null>(null);

  const listQuery = useQuery({
    queryKey: ['medicines', 'list', page, debouncedSearch, category],
    queryFn: () =>
      medicinesApi.list({
        page,
        search: debouncedSearch || undefined,
        category: category || undefined,
      }),
    placeholderData: (previousData) => previousData,
  });

  const allMedicinesQuery = useQuery({
    queryKey: ['medicines', 'all'],
    queryFn: () => fetchAllPages((pageNumber) => medicinesApi.list({ page: pageNumber })),
    staleTime: 60_000,
  });

  const categories = useMemo(() => {
    const values = new Set<string>();
    for (const medicine of allMedicinesQuery.data ?? []) {
      if (medicine.category) values.add(medicine.category);
    }
    return Array.from(values).sort((a, b) => a.localeCompare(b));
  }, [allMedicinesQuery.data]);

  const deleteMutation = useMutation({
    mutationFn: (id: number) => medicinesApi.remove(id),
    onSuccess: () => {
      toast.success('Medicine deleted.');
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const openCreate = () => {
    setEditingMedicine(null);
    setFormOpen(true);
  };

  const openEdit = (medicine: Medicine) => {
    setDetailMedicine(null);
    setEditingMedicine(medicine);
    setFormOpen(true);
  };

  const medicines = listQuery.data?.results ?? [];
  const totalItems = listQuery.data?.count ?? 0;
  const totalPages = Math.max(Math.ceil(totalItems / PAGE_SIZE), 1);
  const hasFilters = Boolean(debouncedSearch || category);

  return (
    <div>
      <PageHeader
        title="Medicines"
        description="Manage the pharmacy catalog, pricing, and category structure."
        actions={
          canManage ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
              Add medicine
            </Button>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              aria-label="Search medicines"
              placeholder="Search medicines by name"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            className="sm:w-48"
            aria-label="Filter medicines by category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {search || category ? <Button variant="ghost" onClick={() => { setSearch(''); setCategory(''); setPage(1); }}>Clear filters</Button> : null}
        </div>

        {listQuery.isLoading ? (
          <TableSkeleton rows={6} columns={6} />
        ) : listQuery.isError ? (
          <ErrorState message={extractApiError(listQuery.error)} onRetry={() => void listQuery.refetch()} />
        ) : medicines.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No medicines match your filters' : 'No medicines yet'}
            description={
              hasFilters
                ? 'Try a different search term or category.'
                : 'Add your first medicine to start building the catalog.'
            }
            action={
              canManage && !hasFilters ? (
                <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                  Add medicine
                </Button>
              ) : null
            }
          />
        ) : (
          <TableViewport label="Medicines">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3 font-medium">Medicine</th>
                  <th scope="col" className="px-5 py-3 font-medium">Category</th>
                  <th scope="col" className="px-5 py-3 font-medium">Price</th>
                  <th scope="col" className="px-5 py-3 font-medium">Available</th>
                  <th scope="col" className="px-5 py-3 font-medium">Nearest expiry</th>
                  <th scope="col" className="px-5 py-3 font-medium">Status</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {medicines.map((medicine) => (
                  <tr key={medicine.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-900">{medicine.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{medicine.sku}</p>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone="emerald">{medicine.category}</Badge>
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-700">{formatCurrency(medicine.price)}</td>
                    <td className="px-5 py-3">
                      <span
                        className={
                          medicine.total_quantity === 0
                            ? 'text-xs font-semibold text-rose-600'
                            : medicine.total_quantity <= 10
                              ? 'text-xs font-semibold text-amber-600'
                              : 'text-xs font-medium text-slate-700'
                        }
                      >
                        {medicine.total_quantity}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{formatDate(medicine.nearest_expiry_date)}</td>
                    <td className="px-5 py-3">
                      <Badge tone={medicine.is_active ? 'sky' : 'neutral'}>
                        {medicine.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailMedicine(medicine)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                          aria-label={`View ${medicine.name}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canManage ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(medicine)}
                              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                              aria-label={`Edit ${medicine.name}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(medicine)}
                              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Delete ${medicine.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        )}

        {!listQuery.isLoading && !listQuery.isError ? (
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
          />
        ) : null}
      </Card>

      <MedicineFormModal
        open={formOpen}
        medicine={editingMedicine}
        onClose={() => {
          setFormOpen(false);
          setEditingMedicine(null);
        }}
      />

      <MedicineDetailModal
        medicine={detailMedicine}
        onClose={() => setDetailMedicine(null)}
        onEdit={openEdit}
        canEdit={canManage}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete medicine"
        message={`Are you sure you want to delete "${deleteTarget?.name ?? ''}"? Medicines with inventory or sales history cannot be deleted.`}
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
