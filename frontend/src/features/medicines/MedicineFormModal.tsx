import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { medicinesApi } from '../../api/medicines';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/useToast';
import { extractApiError } from '../../lib/format';
import type { Medicine } from '../../types';

const medicineSchema = z.object({
  name: z.string().trim().min(1, 'Medicine name is required.'),
  sku: z.string().trim().min(1, 'SKU is required.'),
  category: z.string().trim().min(1, 'Category is required.'),
  manufacturer: z.string().optional(),
  description: z.string().optional(),
  price: z
    .string()
    .trim()
    .min(1, 'Price is required.')
    .refine((value) => /^\d+(\.\d{1,2})?$/.test(value), 'Enter a valid price (e.g. 12.50).'),
  is_active: z.boolean(),
});

type MedicineFormValues = z.infer<typeof medicineSchema>;

interface MedicineFormModalProps {
  open: boolean;
  medicine: Medicine | null;
  onClose: () => void;
}

export function MedicineFormModal({ open, medicine, onClose }: MedicineFormModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<MedicineFormValues>({
    resolver: zodResolver(medicineSchema),
    values: {
      name: medicine?.name ?? '',
      sku: medicine?.sku ?? '',
      category: medicine?.category ?? '',
      manufacturer: medicine?.manufacturer ?? '',
      description: medicine?.description ?? '',
      price: medicine?.price ?? '',
      is_active: medicine?.is_active ?? true,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: MedicineFormValues) => {
      const payload = {
        name: values.name.trim(),
        sku: values.sku.trim(),
        category: values.category.trim(),
        manufacturer: values.manufacturer?.trim() ?? '',
        description: values.description?.trim() ?? '',
        price: values.price,
        is_active: values.is_active,
      };
      return medicine
        ? medicinesApi.update(medicine.id, payload)
        : medicinesApi.create(payload);
    },
    onSuccess: () => {
      toast.success(medicine ? 'Medicine updated.' : 'Medicine added.');
      void queryClient.invalidateQueries({ queryKey: ['medicines'] });
      reset();
      onClose();
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  return (
    <Modal
      open={open}
      title={medicine ? 'Edit medicine' : 'Add medicine'}
      description="Catalog details used across every branch."
      onClose={onClose}
      busy={mutation.isPending}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit((values) => mutation.mutate(values))} loading={mutation.isPending}>
            {medicine ? 'Save changes' : 'Add medicine'}
          </Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        <FormField label="Medicine name" htmlFor="medicine-name" error={errors.name?.message} required>
          <Input id="medicine-name" placeholder="e.g. Amoxicillin 500mg" {...register('name')} />
        </FormField>

        <FormField label="SKU" htmlFor="medicine-sku" error={errors.sku?.message} required>
          <Input id="medicine-sku" placeholder="e.g. AMX-500" {...register('sku')} />
        </FormField>

        <FormField label="Category" htmlFor="medicine-category" error={errors.category?.message} required>
          <Input id="medicine-category" placeholder="e.g. Antibiotic" {...register('category')} />
        </FormField>

        <FormField label="Unit price (NPR)" htmlFor="medicine-price" error={errors.price?.message} required>
          <Input id="medicine-price" inputMode="decimal" placeholder="0.00" {...register('price')} />
        </FormField>

        <FormField label="Manufacturer" htmlFor="medicine-manufacturer" error={errors.manufacturer?.message}>
          <Input id="medicine-manufacturer" placeholder="Optional" {...register('manufacturer')} />
        </FormField>

        <div className="flex items-end">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              {...register('is_active')}
            />
            <span className="text-xs font-medium text-slate-700">Active in catalog</span>
          </label>
        </div>

        <FormField
          label="Description"
          htmlFor="medicine-description"
          error={errors.description?.message}
          className="sm:col-span-2"
        >
          <Textarea id="medicine-description" placeholder="Optional notes about this medicine" {...register('description')} />
        </FormField>
      </form>
    </Modal>
  );
}
