import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { inventoryApi } from '../../api/inventory';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/useToast';
import { extractApiError, formatDate } from '../../lib/format';
import type { MedicineBatch } from '../../types';

const adjustSchema = z.object({
  movement_type: z.enum(['RESTOCK', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN']),
  quantity: z.number().int().min(1, 'Enter a quantity of at least 1.'),
  reason: z.string().max(255).optional(),
});

type AdjustFormValues = z.infer<typeof adjustSchema>;

interface AdjustStockModalProps {
  open: boolean;
  batch: MedicineBatch | null;
  onClose: () => void;
}

export function AdjustStockModal({ open, batch, onClose }: AdjustStockModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm<AdjustFormValues>({
    resolver: zodResolver(adjustSchema),
    values: {
      movement_type: 'RESTOCK',
      quantity: 1,
      reason: '',
    },
  });

  const movementType = watch('movement_type');
  const quantity = Number(watch('quantity')) || 0;
  const signedChange = movementType === 'ADJUSTMENT_OUT' ? -quantity : quantity;
  const currentQuantity = batch?.quantity ?? 0;
  const resultingQuantity = currentQuantity + signedChange;
  const insufficient = resultingQuantity < 0;

  const mutation = useMutation({
    mutationFn: (values: AdjustFormValues) =>
      inventoryApi.adjustStock(batch!.id, {
        movement_type: values.movement_type,
        quantity: values.quantity,
        reason: values.reason?.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Stock adjusted successfully.');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      onClose();
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const onSubmit = (values: AdjustFormValues) => {
    const change =
      values.movement_type === 'ADJUSTMENT_OUT' ? -values.quantity : values.quantity;
    if (currentQuantity + change < 0) {
      setError('quantity', {
        message: `Only ${currentQuantity} units available in this batch.`,
      });
      return;
    }
    mutation.mutate(values);
  };

  return (
    <Modal
      open={open}
      title="Adjust stock"
      description="Add, deduct, or return stock for this batch. Every change is recorded in the movement ledger."
      onClose={onClose}
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit(onSubmit)}
            loading={mutation.isPending}
            disabled={insufficient || quantity < 1}
          >
            Apply adjustment
          </Button>
        </>
      }
    >
      {batch ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">{batch.medicine_name}</p>
                <p className="text-[11px] text-slate-500">
                  {batch.branch_name} · Batch {batch.batch_number}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="emerald">Current: {batch.quantity}</Badge>
                <Badge tone={batch.expiry_date < new Date().toISOString().slice(0, 10) ? 'rose' : 'neutral'}>
                  Expires {formatDate(batch.expiry_date)}
                </Badge>
              </div>
            </div>
          </div>

          <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(onSubmit)}>
            <FormField
              label="Movement type"
              htmlFor="adjust-type"
              error={errors.movement_type?.message}
              required
            >
              <Select id="adjust-type" {...register('movement_type')}>
                <option value="RESTOCK">Restock (add)</option>
                <option value="ADJUSTMENT_IN">Adjustment in (add)</option>
                <option value="ADJUSTMENT_OUT">Adjustment out (deduct)</option>
                <option value="RETURN">Return (add)</option>
              </Select>
            </FormField>

            <FormField label="Quantity" htmlFor="adjust-quantity" error={errors.quantity?.message} required>
              <Input id="adjust-quantity" type="number" min={1} {...register('quantity', { valueAsNumber: true })} />
            </FormField>

            <FormField
              label="Reason"
              htmlFor="adjust-reason"
              error={errors.reason?.message}
              className="sm:col-span-2"
              hint="Optional note for the audit trail."
            >
              <Textarea id="adjust-reason" rows={2} placeholder="e.g. Received supplier delivery" {...register('reason')} />
            </FormField>
          </form>

          <div
            className={
              insufficient
                ? 'rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700'
                : 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700'
            }
          >
            {insufficient
              ? `Cannot deduct ${quantity} units from a batch with ${currentQuantity} available.`
              : `New quantity after adjustment: ${resultingQuantity} units (${signedChange >= 0 ? '+' : ''}${signedChange}).`}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
