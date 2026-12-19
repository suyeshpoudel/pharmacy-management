import { useMemo, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { inventoryApi } from '../../api/inventory';
import { salesApi } from '../../api/sales';
import { fetchAllPages } from '../../api/utils';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FormField } from '../../components/ui/FormField';
import { Input, Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States';
import { useToast } from '../../components/ui/useToast';
import { useAllBranches, useAllMedicines } from '../../hooks/useReferenceData';
import { extractApiError, formatCurrency, formatDateTime } from '../../lib/format';
import type { Medicine, SaleInvoice } from '../../types';
import { useAuth } from '../auth/useAuth';
import { estimateLine, groupSaleStock } from './estimate';
import { clearPendingSale, readPendingSale, savePendingSale } from './recovery';
import type { PendingSale } from './recovery';

interface CartLine {
  medicineId: number;
  name: string;
  sku: string;
  quantity: number;
}


export function SalesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const branchesQuery = useAllBranches();
  const medicinesQuery = useAllMedicines();

  const [branchId, setBranchId] = useState<string>(() => {
    if (!user || user.role === 'SUPER_ADMIN') return '';
    return user.branches.length > 0 ? String(user.branches[0].id) : '';
  });
  const [search, setSearch] = useState('');
  const [pendingBranchId, setPendingBranchId] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<{ sale: PendingSale | null; error: string | null }>(() => {
    try { return { sale: user ? readPendingSale(window.sessionStorage, user.id) : null, error: null }; }
    catch { return { sale: null, error: 'Saved sale recovery data could not be read. Check invoices before starting another sale.' }; }
  });
  const [clearRecoveryOpen, setClearRecoveryOpen] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [successInvoice, setSuccessInvoice] = useState<SaleInvoice | null>(null);
  const [submittedEstimate, setSubmittedEstimate] = useState<number | null>(null);

  const batchesQuery = useQuery({
    queryKey: ['inventory', 'batches', 'pos', branchId],
    queryFn: () =>
      fetchAllPages((page) =>
        inventoryApi.listBatches({
          page,
          branch: Number(branchId),
          exclude_expired: true,
        })
      ),
    enabled: Boolean(branchId),
  });

  const availability = useMemo(() => groupSaleStock(batchesQuery.data ?? []), [batchesQuery.data]);

  const results = useMemo(() => {
    const term = search.trim().toLowerCase();
    const medicines = (medicinesQuery.data ?? []).filter((medicine) => medicine.is_active);
    const filtered = term
      ? medicines.filter(
          (medicine) =>
            medicine.name.toLowerCase().includes(term) ||
            medicine.sku.toLowerCase().includes(term) ||
            medicine.category.toLowerCase().includes(term)
        )
      : medicines;
    return filtered.slice(0, 60);
  }, [medicinesQuery.data, search]);

  const estimates = cart.map((line) => estimateLine(availability.get(line.medicineId), line.quantity));
  const stockChanged = estimates.some((estimate) => !estimate.complete);
  const subtotal = estimates.reduce((sum, estimate) => sum + estimate.cents, 0) / 100;
  const discountAmount = Math.max(Number(discount) || 0, 0);
  const discountInvalid = discount.trim() !== '' && (!Number.isFinite(Number(discount)) || Number(discount) < 0 || !/^\d+(\.\d{1,2})?$/.test(discount));
  const discountExceedsSubtotal = discountAmount > subtotal;
  const total = subtotal - discountAmount;

  const saleMutation = useMutation({
    mutationFn: ({ sale }: { sale: PendingSale; firstAttempt: boolean }) => salesApi.create(sale.payload),
    onSuccess: (invoice, { sale }) => {
      try {
        clearPendingSale(window.sessionStorage, sale.userId);
        setRecovery({ sale: null, error: null });
      } catch {
        setRecovery({ sale: null, error: 'The sale was recorded, but the saved recovery data could not be cleared. Check this invoice before starting another sale.' });
      }
      toast.success(`Sale completed — ${invoice.invoice_number}`);
      setSuccessInvoice(invoice);
      setSubmittedEstimate(sale.estimate);
      setCart([]);
      setDiscount('0');
      setCustomerName('');
      setCustomerPhone('');
      setSearch('');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
    },
    onError: (error, { sale, firstAttempt }) => {
      // A first validation/permission rejection is definitive. After any uncertain
      // result, keep the original attempt even if a subsequent retry is rejected.
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (firstAttempt && status && [400, 401, 403, 404, 422].includes(status)) {
        try { clearPendingSale(window.sessionStorage, sale.userId); setRecovery({ sale: null, error: null }); }
        catch { setRecovery({ sale, error: 'Could not clear the saved attempt. Check invoices before making another sale.' }); }
        toast.error(extractApiError(error));
      } else {
        setRecovery({ sale, error: extractApiError(error, 'The sale response was interrupted.') });
      }
    },
  });

  const submitSale = () => {
    if (!user) return;
    const sale: PendingSale = {
      version: 1,
      userId: user.id,
      createdAt: new Date().toISOString(),
      estimate: Math.max(total, 0),
      payload: {
        branch: Number(branchId),
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        discount_amount: discountAmount.toFixed(2),
        items: cart.map((line) => ({ medicine: line.medicineId, quantity: line.quantity })),
        idempotency_key: crypto.randomUUID(),
      },
    };
    try {
      savePendingSale(window.sessionStorage, sale);
      setRecovery({ sale, error: null });
      saleMutation.mutate({ sale, firstAttempt: true });
    } catch {
      toast.error('Unable to save checkout recovery in this tab. Check browser storage and try again.');
    }
  };

  const clearRecovery = () => {
    if (!user) return;
    try {
      clearPendingSale(window.sessionStorage, user.id);
      setRecovery({ sale: null, error: null });
      setClearRecoveryOpen(false);
    } catch {
      setRecovery((current) => ({ ...current, error: 'Could not clear saved recovery data. Check browser storage and try again.' }));
    }
  };

  const addToCart = (medicine: Medicine) => {
    const stock = availability.get(medicine.id);
    if (!stock || stock.quantity <= 0) return;

    setCart((current) => {
      const existing = current.find((line) => line.medicineId === medicine.id);
      if (existing) {
        if (existing.quantity >= stock.quantity) return current;
        return current.map((line) =>
          line.medicineId === medicine.id ? { ...line, quantity: line.quantity + 1 } : line
        );
      }
      return [
        ...current,
        {
          medicineId: medicine.id,
          name: medicine.name,
          sku: medicine.sku,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (medicineId: number, delta: number) => {
    setCart((current) =>
      current
        .map((line) => {
          if (line.medicineId !== medicineId) return line;
          const next = line.quantity + delta;
          if (next < 1) return line;
          if (next > (availability.get(medicineId)?.quantity ?? 0)) return line;
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0)
    );
  };

  const removeLine = (medicineId: number) => {
    setCart((current) => current.filter((line) => line.medicineId !== medicineId));
  };

  const handleBranchChange = (value: string) => {
    setBranchId(value);
    setPendingBranchId(null);
    setCart([]);
    setSuccessInvoice(null);
    setDiscount('0');
  };

  const startNewSale = () => {
    setSuccessInvoice(null);
    setSearch('');
  };

  const canCheckout =
    Boolean(branchId) &&
    cart.length > 0 &&
    !discountInvalid &&
    !stockChanged &&
    !batchesQuery.isError &&
    !batchesQuery.isLoading &&
    !saleMutation.isPending &&
    !recovery.sale &&
    !recovery.error;

  if (successInvoice) {
    return (
      <div>
        <PageHeader
          title="Sale completed"
          description="The invoice has been created and stock has been deducted."
          actions={<Button onClick={startNewSale}>New sale</Button>}
        />
        <Card className="mx-auto max-w-2xl">
          <div className="flex flex-col items-center border-b border-slate-100 px-6 py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-lg font-semibold text-slate-900">Sale recorded</h2>
            <p className="mt-1 text-sm text-slate-500">
              Invoice {successInvoice.invoice_number} · {formatDateTime(successInvoice.created_at)}
            </p>
          </div>
          <CardContent className="space-y-4">
            {submittedEstimate !== null && Math.round(submittedEstimate * 100) !== Math.round(Number(successInvoice.total_amount) * 100) ? (
              <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">The final total differs from the estimate of {formatCurrency(submittedEstimate)} because stock or batch prices changed. The invoice total is {formatCurrency(successInvoice.total_amount)}.</div>
            ) : null}
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Branch</p>
                <p className="font-medium text-slate-900">
                  {successInvoice.branch_name} ({successInvoice.branch_code})
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Sold by</p>
                <p className="font-medium text-slate-900">{successInvoice.sold_by_username}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Customer</p>
                <p className="font-medium text-slate-900">{successInvoice.customer_name || 'Walk-in customer'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">Phone</p>
                <p className="font-medium text-slate-900">{successInvoice.customer_phone || '—'}</p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {successInvoice.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{item.medicine_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.quantity} × {formatCurrency(item.unit_price)} · Batch {item.batch_number}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-900">{formatCurrency(item.line_total)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1 border-t border-slate-100 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatCurrency(successInvoice.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span>-{formatCurrency(successInvoice.discount_amount)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold text-slate-900">
                <span>Invoice total</span>
                <span>{formatCurrency(successInvoice.total_amount)}</span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Link to={`/invoices/${successInvoice.id}`}>
                <Button variant="outline" leftIcon={<ReceiptText className="h-4 w-4" />}>
                  View invoice
                </Button>
              </Link>
              <Button onClick={startNewSale} leftIcon={<Plus className="h-4 w-4" />}>
                Start new sale
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (recovery.sale || recovery.error) {
    const sale = recovery.sale;
    return (
      <div>
        <PageHeader title="Resolve previous sale" description="Check the result before starting another sale." />
        <Card className="mx-auto max-w-2xl">
          <CardHeader title="Sale outcome not confirmed" description="The previous request may have been recorded, even if its response did not reach this tab." />
          <CardContent className="space-y-4">
            {sale ? <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
              <p>Submitted {formatDateTime(sale.createdAt)} · Branch ID {sale.payload.branch}</p>
              <p className="mt-1">{sale.payload.items.reduce((sum, item) => sum + item.quantity, 0)} items · Estimated total {formatCurrency(sale.estimate)}</p>
            </div> : null}
            {recovery.error ? <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{recovery.error}</p> : null}
            <p className="text-sm leading-6 text-slate-600">Retrying uses the original details and transaction key. If the sale was recorded, the existing invoice will be returned instead of creating another one.</p>
            <div className="flex flex-wrap gap-2">
              {sale ? <Button loading={saleMutation.isPending} onClick={() => saleMutation.mutate({ sale, firstAttempt: false })}>Retry original sale</Button> : null}
              <Link to="/invoices" className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">Check invoices</Link>
              <Button variant="ghost" disabled={saleMutation.isPending} onClick={() => setClearRecoveryOpen(true)}>Clear recovery</Button>
            </div>
            <p className="text-xs text-slate-500">Sale details, including any customer information, are saved in this browser tab until resolved. Closing the tab or clearing browser storage removes them.</p>
          </CardContent>
        </Card>
        <ConfirmDialog open={clearRecoveryOpen} title="Clear this sale recovery?" message="Only clear this after checking invoices and confirming the sale was not recorded, or after you have handled the existing invoice. Clearing it removes the original transaction key; a new sale could create a duplicate." confirmLabel="Clear recovery" loading={false} onCancel={() => setClearRecoveryOpen(false)} onConfirm={clearRecovery} />
      </div>
    );
  }

  if (branchesQuery.isLoading || medicinesQuery.isLoading) {
    return (
      <div>
        <PageHeader title="Sales & Billing" description="Create a sale and deduct stock instantly." />
        <PageLoader />
      </div>
    );
  }

  if (branchesQuery.isError || medicinesQuery.isError) {
    return (
      <div>
        <PageHeader title="Sales & Billing" description="Create a sale and deduct stock instantly." />
        <Card>
          <ErrorState
            message={extractApiError(branchesQuery.error || medicinesQuery.error)}
            onRetry={() => {
              void branchesQuery.refetch();
              void medicinesQuery.refetch();
            }}
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Sales & Billing"
        description="Search medicines, build a cart, and confirm a transaction-safe sale."
        actions={
          <Link to="/invoices">
            <Button variant="outline" leftIcon={<ReceiptText className="h-4 w-4" />}>
              View invoices
            </Button>
          </Link>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor="sale-branch" className="mb-1 block text-xs font-medium text-slate-700">
            Selling branch
          </label>
          <Select id="sale-branch" value={branchId} disabled={saleMutation.isPending} onChange={(event) => { const value = event.target.value; if (cart.length > 0) setPendingBranchId(value); else handleBranchChange(value); }}>
            <option value="">Select a branch</option>
            {(branchesQuery.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.code})
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-end">
          <div className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
            Stock and prices depend on the selling branch. Changing branches clears the current cart.
          </div>
        </div>
      </div>

      {!branchId ? (
        <Card>
          <EmptyState
            title="Select a branch to begin"
            description="Choose the branch you are billing for. Only branches assigned to you are available."
            icon={<ShoppingCart className="h-5 w-5" />}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="min-w-0">
            <div className="border-b border-slate-100 px-5 py-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  aria-label="Search medicines"
                  placeholder="Search medicines by name, SKU, or category"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </div>

            {batchesQuery.isLoading ? (
              <PageLoader />
            ) : batchesQuery.isError ? (
              <ErrorState message={extractApiError(batchesQuery.error)} onRetry={() => void batchesQuery.refetch()} />
            ) : results.length === 0 ? (
              <EmptyState
                title="No medicines found"
                description="Try a different search term or check the medicine catalog."
                icon={<Search className="h-5 w-5" />}
              />
            ) : (
              <ul className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
                {results.map((medicine) => {
                  const stock = availability.get(medicine.id);
                  const available = stock?.quantity ?? 0;
                  const inCart = cart.find((line) => line.medicineId === medicine.id)?.quantity ?? 0;
                  const atLimit = inCart >= available;
                  return (
                    <li key={medicine.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{medicine.name}</p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {medicine.sku} · {medicine.category}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <p className="text-xs font-semibold text-slate-900">
                            {stock ? `${formatCurrency(stock.batches[0].priceCents / 100)} next batch` : formatCurrency(medicine.price)}
                          </p>
                          <p
                            className={
                              available === 0
                                ? 'text-[11px] font-medium text-rose-600'
                                : available <= 10
                                  ? 'text-[11px] font-medium text-amber-600'
                                  : 'text-[11px] text-slate-500'
                            }
                          >
                            {available === 0 ? 'Out of stock' : `${available} available`}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={atLimit ? 'outline' : 'primary'}
                          disabled={available === 0 || atLimit || saleMutation.isPending}
                          onClick={() => addToCart(medicine)}
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          {atLimit && available > 0 ? 'Max' : 'Add'}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {results.length === 60 && !batchesQuery.isLoading && !batchesQuery.isError ? (
              <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing up to 60 medicines. Search to narrow the list.</p>
            ) : null}
          </Card>

          <Card className="h-fit lg:sticky lg:top-20">
            <CardHeader
              title="Current sale"
              description={`${cart.reduce((sum, line) => sum + line.quantity, 0)} item(s) in cart`}
              actions={<Badge tone="emerald">{formatCurrency(Math.max(total, 0))}</Badge>}
            />
            <CardContent className="space-y-3">
              {cart.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-xs text-slate-500">
                  Add medicines from the catalog to start a sale.
                </div>
              ) : (
                <ul className="space-y-2">
                  {cart.map((line, index) => (
                    <li key={line.medicineId} className="rounded-lg border border-slate-200 px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">{line.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {estimates[index].mixedPrices ? 'Multiple batch prices' : `${formatCurrency((availability.get(line.medicineId)?.batches[0]?.priceCents ?? 0) / 100)} each`} · {availability.get(line.medicineId)?.quantity ?? 0} available
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(line.medicineId)}
                          disabled={saleMutation.isPending}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${line.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(line.medicineId, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                            disabled={line.quantity <= 1 || saleMutation.isPending}
                            aria-label={`Decrease quantity of ${line.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-semibold text-slate-900">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(line.medicineId, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                            disabled={line.quantity >= (availability.get(line.medicineId)?.quantity ?? 0) || saleMutation.isPending}
                            aria-label={`Increase quantity of ${line.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-xs font-semibold text-slate-900">
                          {estimates[index].complete ? formatCurrency(estimates[index].cents / 100) : 'Stock changed'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <FormField label="Customer name" htmlFor="sale-customer">
                  <Input
                    id="sale-customer"
                    disabled={saleMutation.isPending}
                    placeholder="Optional"
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                </FormField>
                <FormField label="Customer phone" htmlFor="sale-phone">
                  <Input
                    id="sale-phone"
                    disabled={saleMutation.isPending}
                    placeholder="Optional"
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                  />
                </FormField>
              </div>

              <FormField
                label="Discount (NPR)"
                htmlFor="sale-discount"
                error={discountInvalid ? 'Enter a non-negative amount with up to two decimal places.' : undefined}
                hint={discountExceedsSubtotal ? 'Discount exceeds the estimate. The final subtotal will be checked at checkout.' : undefined}
              >
                <Input
                  id="sale-discount"
                  disabled={saleMutation.isPending}
                  type="number"
                  min={0}
                  step="0.01"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                />
              </FormField>

              <div className="space-y-1 border-t border-slate-100 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span>-{formatCurrency(discountAmount)}</span>
                </div>
                <div className="flex justify-between text-base font-semibold text-slate-900">
                  <span>Estimated total</span>
                  <span>{formatCurrency(Math.max(total, 0))}</span>
                </div>
              </div>

              {stockChanged ? <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Stock has changed. Adjust the affected quantities or remove the items before confirming.</p> : null}
              <Button
                className="w-full"
                disabled={!canCheckout}
                loading={saleMutation.isPending}
                onClick={submitSale}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Confirm sale
              </Button>
              <p className="text-center text-[10px] text-slate-400">
                Estimates use available batches. Stock and prices are confirmed when the sale is recorded.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
      <ConfirmDialog
        open={pendingBranchId !== null}
        title="Change selling branch?"
        message="Changing the branch will clear the current cart and discount."
        confirmLabel="Change branch"
        onCancel={() => setPendingBranchId(null)}
        onConfirm={() => { if (pendingBranchId !== null) handleBranchChange(pendingBranchId); }}
      />
    </div>
  );
}
