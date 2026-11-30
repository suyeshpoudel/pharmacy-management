import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  Pill,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { inventoryApi } from '../../api/inventory';
import { medicinesApi } from '../../api/medicines';
import { salesApi } from '../../api/sales';
import { fetchAllPages } from '../../api/utils';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States';
import { daysUntil, extractApiError, formatCurrency, formatDate, formatDateTime } from '../../lib/format';
import { useAuth } from '../auth/AuthContext';

const LOW_STOCK_THRESHOLD = 10;
const EXPIRY_WINDOW_DAYS = 90;

function localDateKey(value: string | Date): string {
  return new Date(value).toLocaleDateString('en-CA');
}

export function OverviewPage() {
  const { user } = useAuth();

  const medicinesQuery = useQuery({
    queryKey: ['medicines', 'all'],
    queryFn: () => fetchAllPages((page) => medicinesApi.list({ page })),
  });

  const batchesQuery = useQuery({
    queryKey: ['inventory', 'batches', 'all'],
    queryFn: () => fetchAllPages((page) => inventoryApi.listBatches({ page })),
  });

  const salesQuery = useQuery({
    queryKey: ['sales', 'all'],
    queryFn: () => fetchAllPages((page) => salesApi.list({ page })),
  });

  const isLoading = medicinesQuery.isLoading || batchesQuery.isLoading || salesQuery.isLoading;
  const error = medicinesQuery.error || batchesQuery.error || salesQuery.error;

  const medicines = medicinesQuery.data ?? [];
  const batches = batchesQuery.data ?? [];
  const sales = salesQuery.data ?? [];

  const stats = useMemo(() => {
    const todayKey = localDateKey(new Date());
    const totalStock = batches.reduce((sum, batch) => sum + batch.quantity, 0);
    const lowStock = batches
      .filter((batch) => batch.quantity <= LOW_STOCK_THRESHOLD)
      .sort((a, b) => a.quantity - b.quantity);
    const todaysSales = sales
      .filter((sale) => localDateKey(sale.created_at) === todayKey)
      .reduce((sum, sale) => sum + Number(sale.total_amount), 0);

    const expiring = batches
      .filter((batch) => {
        const remaining = daysUntil(batch.expiry_date);
        return remaining !== null && remaining >= 0 && remaining <= EXPIRY_WINDOW_DAYS;
      })
      .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));

    const chart = Array.from({ length: 7 }).map((_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const key = localDateKey(date);
      const total = sales
        .filter((sale) => localDateKey(sale.created_at) === key)
        .reduce((sum, sale) => sum + Number(sale.total_amount), 0);
      return {
        label: date.toLocaleDateString('en-US', { weekday: 'short' }),
        total,
      };
    });

    const recentSales = [...sales]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 5);

    return {
      totalStock,
      lowStock,
      todaysSales,
      expiring,
      chart,
      recentSales,
      todayInvoices: sales.filter((sale) => localDateKey(sale.created_at) === todayKey).length,
    };
  }, [batches, sales]);

  const retryAll = () => {
    void medicinesQuery.refetch();
    void batchesQuery.refetch();
    void salesQuery.refetch();
  };

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Overview" description="A live snapshot of your pharmacy operations." />
        <PageLoader />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader title="Overview" description="A live snapshot of your pharmacy operations." />
        <Card>
          <ErrorState message={extractApiError(error)} onRetry={retryAll} />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        breadcrumb={user?.role === 'SUPER_ADMIN' ? 'System-wide' : 'Your branch'}
        title="Overview"
        description="A live snapshot of your pharmacy operations, inventory health, and sales."
        actions={
          <Link to="/sales">
            <Button leftIcon={<ReceiptText className="h-4 w-4" />}>New sale</Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Medicines"
          value={medicines.length}
          hint="Catalog items available"
          icon={<Pill className="h-4 w-4" />}
        />
        <StatCard
          label="Total Stock Items"
          value={stats.totalStock.toLocaleString()}
          hint={`${batches.length} batches tracked`}
          icon={<Boxes className="h-4 w-4" />}
          tone="sky"
        />
        <StatCard
          label="Low Stock Batches"
          value={stats.lowStock.length}
          hint={`At or below ${LOW_STOCK_THRESHOLD} units`}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Today's Sales"
          value={formatCurrency(stats.todaysSales)}
          hint={`${stats.todayInvoices} invoices today`}
          icon={<TrendingUp className="h-4 w-4" />}
          tone="violet"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Sales overview"
            description="Invoice totals over the last 7 days"
            actions={
              <Badge tone="emerald">
                {formatCurrency(stats.chart.reduce((sum, point) => sum + point.total, 0))}
              </Badge>
            }
          />
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.chart} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#059669" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0))}
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#salesFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Recent sales"
            description="Latest completed invoices"
            actions={
              <Link to="/invoices" className="text-xs font-medium text-emerald-700 hover:text-emerald-800">
                View all
              </Link>
            }
          />
          {stats.recentSales.length === 0 ? (
            <EmptyState
              title="No sales yet"
              description="Completed invoices will appear here."
              icon={<ReceiptText className="h-5 w-5" />}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.recentSales.map((sale) => (
                <li key={sale.id}>
                  <Link
                    to={`/invoices/${sale.id}`}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{sale.invoice_number}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {sale.branch_code} · {formatDateTime(sale.created_at)}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-slate-900">
                      {formatCurrency(sale.total_amount)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Low stock medicines"
            description="Batches that need restocking soon"
            actions={
              <Link to="/inventory" className="text-xs font-medium text-emerald-700 hover:text-emerald-800">
                Manage inventory
              </Link>
            }
          />
          {stats.lowStock.length === 0 ? (
            <EmptyState
              title="Stock levels look healthy"
              description="No batches are currently at or below the low stock threshold."
              icon={<Boxes className="h-5 w-5" />}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.lowStock.slice(0, 5).map((batch) => (
                <li key={batch.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">{batch.medicine_name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {batch.branch_code} · Batch {batch.batch_number}
                    </p>
                  </div>
                  <Badge tone={batch.quantity === 0 ? 'rose' : 'amber'}>{batch.quantity} left</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Expiring medicines"
            description={`Batches expiring within ${EXPIRY_WINDOW_DAYS} days`}
            actions={
              <Link to="/inventory" className="text-xs font-medium text-emerald-700 hover:text-emerald-800">
                Review batches
              </Link>
            }
          />
          {stats.expiring.length === 0 ? (
            <EmptyState
              title="No near-expiry batches"
              description="No stock is expiring in the next few months."
              icon={<CalendarClock className="h-5 w-5" />}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.expiring.slice(0, 5).map((batch) => {
                const remaining = daysUntil(batch.expiry_date);
                return (
                  <li key={batch.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{batch.medicine_name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {batch.branch_code} · {formatDate(batch.expiry_date)}
                      </p>
                    </div>
                    <Badge tone={remaining !== null && remaining <= 30 ? 'rose' : 'amber'}>
                      {remaining === 0 ? 'Expires today' : `${remaining} days`}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
