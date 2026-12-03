import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer, ReceiptText } from 'lucide-react';
import { branchesApi } from '../../api/branches';
import { salesApi } from '../../api/sales';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { TableViewport } from '../../components/ui/TableViewport';
import { ErrorState, PageLoader } from '../../components/ui/States';
import { Logo } from '../../components/layout/Logo';
import { extractApiError, formatCurrency, formatDateTime } from '../../lib/format';

export function InvoiceDetailPage() {
  const params = useParams();
  const invoiceId = Number(params.id);
  const validId = Number.isFinite(invoiceId) && invoiceId > 0;

  const invoiceQuery = useQuery({
    queryKey: ['sales', 'detail', invoiceId],
    queryFn: () => salesApi.get(invoiceId),
    enabled: validId,
  });

  const invoice = invoiceQuery.data;
  const branchQuery = useQuery({
    queryKey: ['branches', 'detail', invoice?.branch],
    queryFn: () => branchesApi.get(invoice!.branch),
    enabled: Boolean(invoice?.branch),
  });

  if (!validId || invoiceQuery.isError) {
    return (
      <div>
        <PageHeader title="Invoice details" />
        <Card>
          <ErrorState
            title="Invoice not available"
            message={validId ? extractApiError(invoiceQuery.error) : 'The invoice ID is invalid.'}
            onRetry={validId ? () => void invoiceQuery.refetch() : undefined}
          />
        </Card>
      </div>
    );
  }

  if (invoiceQuery.isLoading || !invoice) {
    return (
      <div>
        <PageHeader title="Invoice details" />
        <PageLoader />
      </div>
    );
  }

  const branch = branchQuery.data;

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="Invoice details"
          description={invoice.invoice_number}
          actions={
            <>
              <Link to="/invoices">
                <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                  Back to invoices
                </Button>
              </Link>
              <Button leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                Print invoice
              </Button>
            </>
          }
        />
      </div>

      <Card className="print-area mx-auto max-w-3xl overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-6 py-6 sm:flex-row sm:items-start sm:justify-between">
          <Logo />
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">Invoice</p>
            <p className="text-lg font-semibold text-slate-900">{invoice.invoice_number}</p>
            <p className="mt-1 text-xs text-slate-500">{formatDateTime(invoice.created_at)}</p>
            <div className="mt-2 sm:flex sm:justify-end">
              <Badge tone="emerald">Paid</Badge>
            </div>
          </div>
        </div>

        <div className="grid gap-5 border-b border-slate-200 px-6 py-5 sm:grid-cols-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Billed to</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {invoice.customer_name || 'Walk-in customer'}
            </p>
            <p className="text-xs text-slate-500">{invoice.customer_phone || 'No phone provided'}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Branch</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {branch?.name ?? invoice.branch_name}
            </p>
            <p className="text-xs text-slate-500">{branch?.code ?? invoice.branch_code}</p>
            {branch?.address ? <p className="mt-1 text-xs text-slate-500">{branch.address}</p> : null}
            {branch?.phone ? <p className="text-xs text-slate-500">{branch.phone}</p> : null}
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Sold by</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{invoice.sold_by_username}</p>
            <p className="text-xs text-slate-500">Staff member</p>
          </div>
        </div>

        <TableViewport label="Invoice items">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                <th scope="col" className="px-6 py-2.5 font-medium">Medicine</th>
                <th scope="col" className="px-6 py-2.5 font-medium">Batch</th>
                <th scope="col" className="px-6 py-2.5 text-right font-medium">Qty</th>
                <th scope="col" className="px-6 py-2.5 text-right font-medium">Unit price</th>
                <th scope="col" className="px-6 py-2.5 text-right font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-6 py-3 text-xs font-medium text-slate-900">{item.medicine_name}</td>
                  <td className="px-6 py-3 text-xs text-slate-500">{item.batch_number}</td>
                  <td className="px-6 py-3 text-right text-xs text-slate-700">{item.quantity}</td>
                  <td className="px-6 py-3 text-right text-xs text-slate-700">
                    {formatCurrency(item.unit_price)}
                  </td>
                  <td className="px-6 py-3 text-right text-xs font-semibold text-slate-900">
                    {formatCurrency(item.line_total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableViewport>

        <div className="border-t border-slate-200 px-6 py-5">
          <div className="ml-auto max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{formatCurrency(invoice.subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Discount</span>
              <span>-{formatCurrency(invoice.discount_amount)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
              <span>Grand total</span>
              <span>{formatCurrency(invoice.total_amount)}</span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 text-center">
          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <ReceiptText className="h-3.5 w-3.5" />
            Thank you for choosing {branch?.name ?? invoice.branch_name}. This invoice was generated by
            PharmacyOS.
          </p>
        </div>
      </Card>
    </div>
  );
}
