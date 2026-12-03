import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Eye, ReceiptText, Search } from 'lucide-react';
import { salesApi } from '../../api/sales';
import { fetchAllPages } from '../../api/utils';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableViewport } from '../../components/ui/TableViewport';
import { Pagination } from '../../components/ui/Pagination';
import { EmptyState, ErrorState, TableSkeleton } from '../../components/ui/States';
import { useDebounce } from '../../hooks/useDebounce';
import { useAllBranches } from '../../hooks/useReferenceData';
import { extractApiError, formatCurrency, formatDateTime } from '../../lib/format';

const PAGE_SIZE = 15;

export function InvoicesPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const debouncedSearch = useDebounce(search);
  const branchesQuery = useAllBranches();

  const salesQuery = useQuery({
    queryKey: ['sales', 'all'],
    queryFn: () => fetchAllPages((pageNumber) => salesApi.list({ page: pageNumber })),
  });

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    return (salesQuery.data ?? []).filter((invoice) => {
      if (branchFilter && invoice.branch !== Number(branchFilter)) return false;
      if (!term) return true;
      return (
        invoice.invoice_number.toLowerCase().includes(term) ||
        invoice.customer_name.toLowerCase().includes(term) ||
        invoice.customer_phone.toLowerCase().includes(term) ||
        invoice.branch_name.toLowerCase().includes(term) ||
        invoice.sold_by_username.toLowerCase().includes(term)
      );
    });
  }, [salesQuery.data, debouncedSearch, branchFilter]);

  const totalItems = filtered.length;
  const totalPages = Math.max(Math.ceil(totalItems / PAGE_SIZE), 1);
  const currentPage = Math.min(page, totalPages);
  const invoices = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const hasFilters = Boolean(debouncedSearch || branchFilter);

  const resetFilters = () => {
    setSearch('');
    setBranchFilter('');
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Search completed sales, review totals, and open printable invoice details."
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              aria-label="Search invoices"
              placeholder="Search invoice number, customer, branch, or staff"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            className="sm:w-56"
            aria-label="Filter invoices by branch"
            value={branchFilter}
            onChange={(event) => {
              setBranchFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All branches</option>
            {(branchesQuery.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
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

        {salesQuery.isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : salesQuery.isError ? (
          <ErrorState message={extractApiError(salesQuery.error)} onRetry={() => void salesQuery.refetch()} />
        ) : invoices.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No invoices match your search' : 'No invoices yet'}
            description={
              hasFilters
                ? 'Try another invoice number, customer, or branch.'
                : 'Completed sales will appear here with full invoice details.'
            }
            icon={<ReceiptText className="h-5 w-5" />}
            action={
              !hasFilters ? (
                <Link
                  to="/sales"
                  className="inline-flex h-9 items-center rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Create a sale
                </Link>
              ) : null
            }
          />
        ) : (
          <TableViewport label="Invoices">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                  <th scope="col" className="px-5 py-3 font-medium">Invoice</th>
                  <th scope="col" className="px-5 py-3 font-medium">Date</th>
                  <th scope="col" className="px-5 py-3 font-medium">Branch</th>
                  <th scope="col" className="px-5 py-3 font-medium">Customer</th>
                  <th scope="col" className="px-5 py-3 font-medium">Sold by</th>
                  <th scope="col" className="px-5 py-3 font-medium">Items</th>
                  <th scope="col" className="px-5 py-3 font-medium">Total</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="transition-colors hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-900">{invoice.invoice_number}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {invoice.discount_amount !== '0.00' ? (
                          <Badge tone="amber">Discount applied</Badge>
                        ) : (
                          'Full price'
                        )}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{formatDateTime(invoice.created_at)}</td>
                    <td className="px-5 py-3">
                      <p className="text-xs font-medium text-slate-700">{invoice.branch_name}</p>
                      <p className="text-[11px] text-slate-500">{invoice.branch_code}</p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-xs text-slate-700">{invoice.customer_name || 'Walk-in customer'}</p>
                      <p className="text-[11px] text-slate-500">{invoice.customer_phone || '—'}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{invoice.sold_by_username}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{invoice.items.length}</td>
                    <td className="px-5 py-3 text-xs font-semibold text-slate-900">
                      {formatCurrency(invoice.total_amount)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end">
                        <Link
                          to={`/invoices/${invoice.id}`}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                          aria-label={`View invoice ${invoice.invoice_number}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableViewport>
        )}

        {!salesQuery.isLoading && !salesQuery.isError ? (
          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            onPageChange={setPage}
          />
        ) : null}
      </Card>
    </div>
  );
}
