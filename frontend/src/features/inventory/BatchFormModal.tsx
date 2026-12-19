import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { inventoryApi } from '../../api/inventory';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/useToast';
import { useAllBranches, useAllMedicines } from '../../hooks/useReferenceData';
import { extractApiError } from '../../lib/format';
import type { MedicineBatch } from '../../types';

const batchSchema = z.object({
  medicine: z.number().int().positive('Select a medicine.'),
  branch: z.number().int().positive('Select a branch.'),
  batch_number: z.string().trim().min(1, 'Batch number is required.'),
  expiry_date: z.string().min(1, 'Expiry date is required.'),
  price: z
    .string()
    .optional()
    .refine(
      (value) => !value || /^\d+(\.\d{1,2})?$/.test(value),
      'Enter a valid price or leave it blank.'
    ),
  quantity: z.number().int().min(0, 'Quantity cannot be negative.'),
});

type BatchFormValues = z.infer<typeof batchSchema>;

interface BatchFormModalProps {
  open: boolean;
  batch: MedicineBatch | null;
  defaultBranchId?: number;
  onClose: () => void;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BatchFormModal({ open, batch, defaultBranchId, onClose }: BatchFormModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const branchesQuery = useAllBranches();
  const medicinesQuery = useAllMedicines();
  const isEditing = Boolean(batch);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BatchFormValues>({
    resolver: zodResolver(batchSchema),
    values: {
      medicine: batch?.medicine ?? 0,
      branch: batch?.branch ?? defaultBranchId ?? 0,
      batch_number: batch?.batch_number ?? '',
      expiry_date: batch?.expiry_date ?? todayIso(),
      price: batch?.price ?? '',
      quantity: batch?.quantity ?? 0,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: BatchFormValues) => {
      if (batch) {
        return inventoryApi.updateBatch(batch.id, {
          batch_number: values.batch_number.trim(),
          expiry_date: values.expiry_date,
          price: values.price ? values.price : null,
        });
      }
      return inventoryApi.createBatch({
        medicine: values.medicine,
        branch: values.branch,
        batch_number: values.batch_number.trim(),
        expiry_date: values.expiry_date,
        price: values.price ? values.price : null,
        quantity: values.quantity,
      });
    },
    onSuccess: () => {
      toast.success(isEditing ? 'Batch updated.' : 'Batch added to inventory.');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      onClose();
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  return (
    <Modal
      open={open}
      title={isEditing ? 'Edit batch' : 'Add inventory batch'}
      description={
        isEditing
          ? 'Update batch metadata. Use stock adjustment to change quantities.'
          : 'Create a branch-specific batch and record its initial stock.'
      }
      onClose={onClose}
      busy={mutation.isPending}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit((values) => mutation.mutate(values))} loading={mutation.isPending}>
            {isEditing ? 'Save changes' : 'Add batch'}
          </Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        <FormField label="Medicine" htmlFor="batch-medicine" error={errors.medicine?.message} required>
          <Select id="batch-medicine" disabled={isEditing} {...register('medicine', { valueAsNumber: true })}>
            <option value={0}>Select a medicine</option>
            {(medicinesQuery.data ?? []).map((medicine) => (
              <option key={medicine.id} value={medicine.id}>
                {medicine.name} ({medicine.sku})
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Branch" htmlFor="batch-branch" error={errors.branch?.message} required>
          <Select id="batch-branch" disabled={isEditing} {...register('branch', { valueAsNumber: true })}>
            <option value={0}>Select a branch</option>
            {(branchesQuery.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name} ({branch.code})
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Batch number" htmlFor="batch-number" error={errors.batch_number?.message} required>
          <Input id="batch-number" placeholder="e.g. BATCH-204" {...register('batch_number')} />
        </FormField>

        <FormField label="Expiry date" htmlFor="batch-expiry" error={errors.expiry_date?.message} required>
          <Input id="batch-expiry" type="date" {...register('expiry_date')} />
        </FormField>

        <FormField
          label="Batch price (NPR)"
          htmlFor="batch-price"
          error={errors.price?.message}
          hint="Optional. Defaults to the medicine's unit price."
        >
          <Input id="batch-price" inputMode="decimal" placeholder="0.00" {...register('price')} />
        </FormField>

        <FormField
          label="Initial quantity"
          htmlFor="batch-quantity"
          error={errors.quantity?.message}
          hint={isEditing ? 'Use Adjust stock to change a batch quantity.' : undefined}
          required={!isEditing}
        >
          <Input
            id="batch-quantity"
            type="number"
            min={0}
            disabled={isEditing}
            {...register('quantity', { valueAsNumber: true })}
          />
        </FormField>
      </form>
    </Modal>
  );
}
