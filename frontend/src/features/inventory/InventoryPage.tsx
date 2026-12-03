import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownUp,
  Boxes,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { inventoryApi } from '../../api/inventory';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableViewport } from '../../components/ui/TableViewport';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { useToast } from '../../components/ui/useToast';
import { useAllBranches, useAllMedicines } from '../../hooks/useReferenceData';
import { daysUntil, extractApiError, formatCurrency, formatDate, formatDateTime } from '../../lib/format';
import { canManageInventory } from '../../lib/permissions';
import type { MedicineBatch, MovementType } from '../../types';
import { useAuth } from '../auth/useAuth';
import { AdjustStockModal } from './AdjustStockModal';
import { BatchFormModal } from './BatchFormModal';

const PAGE_SIZE = 20;
const LOW_STOCK_THRESHOLD = 10;
const EXPIRY_WINDOW_DAYS = 90;

const movementLabels: Record<MovementType, string> = {
  RESTOCK: 'Restock',
  PURCHASE: 'Purchase',
  ADJUSTMENT_IN: 'Adjustment in',
  ADJUSTMENT_OUT: 'Adjustment out',
  SALE: 'Sale',
  RETURN: 'Return',
  DAMAGED: 'Damaged',
  EXPIRED: 'Expired',
};

function movementTone(type: MovementType): 'emerald' | 'sky' | 'amber' | 'rose' | 'violet' | 'neutral' {
  switch (type) {
    case 'RESTOCK':
    case 'RETURN':
      return 'emerald';
    case 'PURCHASE':
      return 'sky';
    case 'ADJUSTMENT_IN':
      return 'sky';
    case 'ADJUSTMENT_OUT':
    case 'DAMAGED':
    case 'EXPIRED':
      return 'amber';
    case 'SALE':
      return 'violet';
    default:
      return 'neutral';
  }
}

export function InventoryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const canManage = canManageInventory(user);

  const branchesQuery = useAllBranches();
  const medicinesQuery = useAllMedicines();

  const [tab, setTab] = useState<'batches' | 'movements'>('batches');
  const [page, setPage] = useState(1);
  const [branchFilter, setBranchFilter] = useState('');
  const [medicineFilter, setMedicineFilter] = useState('');
  const [movementFilter, setMovementFilter] = useState('');
  const [excludeExpired, setExcludeExpired] = useState(false);

  const [batchFormOpen, setBatchFormOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<MedicineBatch | null>(null);
  const [adjustingBatch, setAdjustingBatch] = useState<MedicineBatch | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MedicineBatch | null>(null);

  const batchesQuery = useQuery({
    queryKey: ['inventory', 'batches', page, branchFilter, medicineFilter, excludeExpired],
    queryFn: () =>
      inventoryApi.listBatches({
        page,
        branch: branchFilter ? Number(branchFilter) : '',
        medicine: medicineFilter ? Number(medicineFilter) : '',
        exclude_expired: excludeExpired,
      }),
    enabled: tab === 'batches',
    placeholderData: (previousData) => previousData,
  });

  const movementsQuery = useQuery({
    queryKey: ['inventory', 'movements', page, branchFilter, medicineFilter, movementFilter],
    queryFn: () =>
      inventoryApi.listMovements({
        page,
        branch: branchFilter ? Number(branchFilter) : '',
        medicine: medicineFilter ? Number(medicineFilter) : '',
        movement_type: (movementFilter as MovementType) || '',
      }),
    enabled: tab === 'movements',
    placeholderData: (previousData) => previousData,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => inventoryApi.removeBatch(id),
    onSuccess: () => {
      toast.success('Batch deleted.');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const defaultBranchId =
    user && user.role !== 'SUPER_ADMIN' && user.branches.length === 1 ? user.branches[0].id : undefined;

  const activeQuery = tab === 'batches' ? batchesQuery : movementsQuery;
  const totalItems = activeQuery.data?.count ?? 0;
  const totalPages = Math.max(Math.ceil(totalItems / PAGE_SIZE), 1);
  const batches = batchesQuery.data?.results ?? [];
  const movements = movementsQuery.data?.results ?? [];
  const hasFilters = Boolean(branchFilter || medicineFilter || excludeExpired || movementFilter);

  const changeTab = (nextTab: 'batches' | 'movements') => {
    setTab(nextTab);
    setPage(1);
  };

  const resetFilters = () => {
    setBranchFilter('');
    setMedicineFilter('');
    setMovementFilter('');
    setExcludeExpired(false);
    setPage(1);
  };

  const openCreate = () => {
    setEditingBatch(null);
    setBatchFormOpen(true);
  };

  const openEdit = (batch: MedicineBatch) => {
    setEditingBatch(batch);
    setBatchFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Inventory"
        description="Monitor branch batches, stock levels, expiry risk, and every stock movement."
        actions={
          canManage ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
              Add batch
            </Button>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => changeTab('batches')}
                aria-pressed={tab === 'batches'}
                className={
                  tab === 'batches'
                    ? 'rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-sm'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800'
                }
              >
                Batches
              </button>
              <button
                type="button"
                onClick={() => changeTab('movements')}
                aria-pressed={tab === 'movements'}
                className={
                  tab === 'movements'
                    ? 'rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-sm'
                    : 'rounded-md px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800'
                }
              >
                Stock movements
              </button>
            </div>
            <span className="text-[11px] text-slate-400">
              {tab === 'batches'
                ? 'Branch-specific stock with expiry tracking'
                : 'Immutable audit trail of inventory changes'}
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              aria-label="Filter inventory by branch"
              value={branchFilter}
              onChange={(event) => {
                setBranchFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All authorized branches</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter inventory by medicine"
              value={medicineFilter}
              onChange={(event) => {
                setMedicineFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All medicines</option>
              {(medicinesQuery.data ?? []).map((medicine) => (
                <option key={medicine.id} value={medicine.id}>
                  {medicine.name}
                </option>
              ))}
            </Select>

            {tab === 'movements' ? (
              <Select
                aria-label="Filter by movement type"
                value={movementFilter}
                onChange={(event) => {
                  setMovementFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All movement types</option>
                {Object.entries(movementLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            ) : (
              <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3">
                <input
                  type="checkbox"
                  checked={excludeExpired}
                  onChange={(event) => {
                    setExcludeExpired(event.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs font-medium text-slate-600">Hide expired batches</span>
              </label>
            )}

            {hasFilters ? (
              <Button variant="ghost" size="sm" onClick={resetFilters} leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {tab === 'batches' ? (
          batchesQuery.isLoading ? (
            <TableSkeleton rows={6} columns={7} />
          ) : batchesQuery.isError ? (
            <ErrorState message={extractApiError(batchesQuery.error)} onRetry={() => void batchesQuery.refetch()} />
          ) : batches.length === 0 ? (
            <EmptyState
              title={hasFilters ? 'No batches match your filters' : 'No inventory batches yet'}
              description={
                hasFilters
                  ? 'Adjust your filters to see more inventory.'
                  : 'Add a batch to start tracking stock for a medicine in a branch.'
              }
              action={
                canManage && !hasFilters ? (
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                    Add batch
                  </Button>
                ) : null
              }
              icon={<Boxes className="h-5 w-5" />}
            />
          ) : (
            <TableViewport label="Inventory batches">
              <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                    <th scope="col" className="px-5 py-3 font-medium">Medicine</th>
                    <th scope="col" className="px-5 py-3 font-medium">Branch</th>
                    <th scope="col" className="px-5 py-3 font-medium">Batch</th>
                    <th scope="col" className="px-5 py-3 font-medium">Expiry</th>
                    <th scope="col" className="px-5 py-3 font-medium">Quantity</th>
                    <th scope="col" className="px-5 py-3 font-medium">Price</th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((batch) => {
                    const remaining = daysUntil(batch.expiry_date);
                    const expired = batch.is_expired || (remaining !== null && remaining < 0);
                    const expiringSoon = !expired && remaining !== null && remaining <= EXPIRY_WINDOW_DAYS;
                    return (
                      <tr key={batch.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="text-xs font-semibold text-slate-900">{batch.medicine_name}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{batch.medicine_sku}</p>
                        </td>
                        <td className="px-5 py-3">
                          <p className="text-xs font-medium text-slate-700">{batch.branch_name}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{batch.branch_code}</p>
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-700">{batch.batch_number}</td>
                        <td className="px-5 py-3">
                          <div className="flex flex-col gap-1">
                            <span className="text-xs text-slate-700">{formatDate(batch.expiry_date)}</span>
                            {expired ? (
                              <Badge tone="rose">Expired</Badge>
                            ) : expiringSoon ? (
                              <Badge tone="amber">
                                {remaining === 0 ? 'Expires today' : `${remaining} days left`}
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={
                              batch.quantity === 0
                                ? 'text-xs font-semibold text-rose-600'
                                : batch.quantity <= LOW_STOCK_THRESHOLD
                                  ? 'text-xs font-semibold text-amber-600'
                                  : 'text-xs font-medium text-slate-700'
                            }
                          >
                            {batch.quantity}
                          </span>
                          {batch.quantity === 0 ? (
                            <p className="text-[10px] text-rose-500">Out of stock</p>
                          ) : batch.quantity <= LOW_STOCK_THRESHOLD ? (
                            <p className="text-[10px] text-amber-500">Low stock</p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-700">
                          {formatCurrency(batch.effective_price)}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {canManage ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setAdjustingBatch(batch)}
                                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                                  aria-label={`Adjust stock for ${batch.medicine_name}`}
                                  title="Adjust stock"
                                >
                                  <ArrowDownUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEdit(batch)}
                                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                                  aria-label={`Edit batch ${batch.batch_number}`}
                                  title="Edit batch"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(batch)}
                                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                                  aria-label={`Delete batch ${batch.batch_number}`}
                                  title="Delete batch"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-400">Read only</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableViewport>
          )
        ) : movementsQuery.isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : movementsQuery.isError ? (
          <ErrorState message={extractApiError(movementsQuery.error)} onRetry={() => void movementsQuery.refetch()} />
        ) : movements.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No stock movements match your filters' : 'No stock movements yet'}
            description="Stock adjustments and sales will appear in this audit ledger."
            icon={<Search className="h-5 w-5" />}
          />
        ) : (
          <TableViewport label="Stock movements">
            <table className="w-full min-w-[920px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3 font-medium">Type</th>
                  <th scope="col" className="px-5 py-3 font-medium">Medicine</th>
                  <th scope="col" className="px-5 py-3 font-medium">Batch</th>
                  <th scope="col" className="px-5 py-3 font-medium">Change</th>
                  <th scope="col" className="px-5 py-3 font-medium">Quantity</th>
                  <th scope="col" className="px-5 py-3 font-medium">Reason</th>
                  <th scope="col" className="px-5 py-3 font-medium">By</th>
                  <th scope="col" className="px-5 py-3 font-medium">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((movement) => (
                  <tr key={movement.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <Badge tone={movementTone(movement.movement_type)}>
                        {movementLabels[movement.movement_type]}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-900">{movement.medicine_name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{movement.branch_code}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{movement.batch_number}</td>
                    <td className="px-5 py-3">
                      <span
                        className={
                          movement.quantity_change >= 0
                            ? 'text-xs font-semibold text-emerald-600'
                            : 'text-xs font-semibold text-rose-600'
                        }
                      >
                        {movement.quantity_change >= 0 ? '+' : ''}
                        {movement.quantity_change}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {movement.previous_quantity} → {movement.new_quantity}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{movement.reason || '—'}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{movement.performed_by_username}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(movement.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        )}

        {!activeQuery.isLoading && !activeQuery.isError ? (
          <Pagination page={page} totalPages={totalPages} totalItems={totalItems} onPageChange={setPage} />
        ) : null}
      </Card>

      <BatchFormModal
        open={batchFormOpen}
        batch={editingBatch}
        defaultBranchId={defaultBranchId}
        onClose={() => {
          setBatchFormOpen(false);
          setEditingBatch(null);
        }}
      />

      <AdjustStockModal
        open={Boolean(adjustingBatch)}
        batch={adjustingBatch}
        onClose={() => setAdjustingBatch(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete batch"
        message={`Delete batch ${deleteTarget?.batch_number ?? ''} for ${deleteTarget?.medicine_name ?? 'this medicine'}? Batches with stock movements or sales history cannot be deleted.`}
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
