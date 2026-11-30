import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { formatCurrency, formatDate, formatDateTime } from '../../lib/format';
import type { Medicine } from '../../types';

interface MedicineDetailModalProps {
  medicine: Medicine | null;
  onClose: () => void;
  onEdit: (medicine: Medicine) => void;
  canEdit: boolean;
}

export function MedicineDetailModal({ medicine, onClose, onEdit, canEdit }: MedicineDetailModalProps) {
  return (
    <Modal
      open={Boolean(medicine)}
      title={medicine?.name ?? 'Medicine details'}
      description={medicine?.sku}
      onClose={onClose}
      footer={
        canEdit && medicine ? (
          <Button onClick={() => onEdit(medicine)}>Edit medicine</Button>
        ) : null
      }
    >
      {medicine ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="emerald">{medicine.category}</Badge>
            <Badge tone={medicine.is_active ? 'sky' : 'neutral'}>
              {medicine.is_active ? 'Active' : 'Inactive'}
            </Badge>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Unit price</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{formatCurrency(medicine.price)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Available quantity</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{medicine.total_quantity}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Nearest expiry</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatDate(medicine.nearest_expiry_date)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Manufacturer</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {medicine.manufacturer || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Description</dt>
              <dd className="mt-0.5 text-sm text-slate-700">{medicine.description || 'No description provided.'}</dd>
            </div>
          </dl>

          <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            Created {formatDateTime(medicine.created_at)} · Updated {formatDateTime(medicine.updated_at)}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
