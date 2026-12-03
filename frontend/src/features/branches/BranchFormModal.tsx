import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { branchesApi } from '../../api/branches';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input, Textarea } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/useToast';
import { extractApiError } from '../../lib/format';
import type { Branch } from '../../types';

const branchSchema = z.object({
  name: z.string().trim().min(1, 'Branch name is required.'),
  code: z.string().trim().min(1, 'Branch code is required.').max(32, 'Code must be 32 characters or fewer.'),
  address: z.string().trim().min(1, 'Address is required.'),
  phone: z.string().optional(),
  email: z
    .string()
    .optional()
    .refine((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), 'Enter a valid email address.'),
  is_active: z.boolean(),
});

type BranchFormValues = z.infer<typeof branchSchema>;

interface BranchFormModalProps {
  open: boolean;
  branch: Branch | null;
  onClose: () => void;
}

export function BranchFormModal({ open, branch, onClose }: BranchFormModalProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    values: {
      name: branch?.name ?? '',
      code: branch?.code ?? '',
      address: branch?.address ?? '',
      phone: branch?.phone ?? '',
      email: branch?.email ?? '',
      is_active: branch?.is_active ?? true,
    },
  });

  const mutation = useMutation({
    mutationFn: (values: BranchFormValues) => {
      const payload = {
        name: values.name.trim(),
        code: values.code.trim().toUpperCase(),
        address: values.address.trim(),
        phone: values.phone?.trim() ?? '',
        email: values.email?.trim() ?? '',
        is_active: values.is_active,
      };
      return branch ? branchesApi.update(branch.id, payload) : branchesApi.create(payload);
    },
    onSuccess: () => {
      toast.success(branch ? 'Branch updated.' : 'Branch created.');
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      onClose();
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  return (
    <Modal
      open={open}
      title={branch ? 'Edit branch' : 'Create branch'}
      description="Branch details are used across inventory, sales, and user assignments."
      onClose={onClose}
      busy={mutation.isPending}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit((values) => mutation.mutate(values))} loading={mutation.isPending}>
            {branch ? 'Save changes' : 'Create branch'}
          </Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((values) => mutation.mutate(values))}>
        <FormField label="Branch name" htmlFor="branch-name" error={errors.name?.message} required>
          <Input id="branch-name" placeholder="e.g. Downtown Pharmacy" {...register('name')} />
        </FormField>

        <FormField label="Branch code" htmlFor="branch-code" error={errors.code?.message} required>
          <Input id="branch-code" placeholder="e.g. DTN-01" {...register('code')} />
        </FormField>

        <FormField label="Phone" htmlFor="branch-phone" error={errors.phone?.message}>
          <Input id="branch-phone" placeholder="Optional" {...register('phone')} />
        </FormField>

        <FormField label="Email" htmlFor="branch-email" error={errors.email?.message}>
          <Input id="branch-email" type="email" placeholder="Optional" {...register('email')} />
        </FormField>

        <FormField
          label="Address"
          htmlFor="branch-address"
          error={errors.address?.message}
          className="sm:col-span-2"
          required
        >
          <Textarea id="branch-address" rows={3} placeholder="Street, city, postal code" {...register('address')} />
        </FormField>

        <div className="sm:col-span-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              {...register('is_active')}
            />
            <span className="text-xs font-medium text-slate-700">Branch is active</span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
