import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { usersApi } from '../../api/users';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input, Select } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/useToast';
import { useAllBranches } from '../../hooks/useReferenceData';
import { extractApiError } from '../../lib/format';
import { isSuperAdmin, roleLabel } from '../../lib/permissions';
import type { User, UserRole } from '../../types';
import { useAuth } from '../auth/useAuth';

const userSchema = z
  .object({
    username: z.string().trim().min(1, 'Username is required.'),
    email: z.string().trim().email('Enter a valid email address.'),
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    password: z
      .string()
      .optional()
      .refine((value) => !value || value.length >= 8, 'Password must be at least 8 characters.'),
    role: z.enum(['SUPER_ADMIN', 'BRANCH_ADMIN', 'STAFF']),
    is_active: z.boolean(),
    branch_ids: z.array(z.number()),
  })
  .refine((values) => values.role === 'SUPER_ADMIN' || values.branch_ids.length > 0, {
    message: 'Assign at least one branch to non-super-admin users.',
    path: ['branch_ids'],
  });

type UserFormValues = z.infer<typeof userSchema>;

interface UserFormModalProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
}

export function UserFormModal({ open, user, onClose }: UserFormModalProps) {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const branchesQuery = useAllBranches();
  const actorIsSuperAdmin = isSuperAdmin(currentUser);
  const isEditing = Boolean(user);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    values: {
      username: user?.username ?? '',
      email: user?.email ?? '',
      first_name: user?.first_name ?? '',
      last_name: user?.last_name ?? '',
      password: '',
      role: (user?.role ?? 'STAFF') as UserRole,
      is_active: user?.is_active ?? true,
      branch_ids: user?.branch_ids ?? [],
    },
  });

  const selectedRole = watch('role');
  const selectedBranches = watch('branch_ids') ?? [];
  const roleOptions: UserRole[] = actorIsSuperAdmin
    ? ['SUPER_ADMIN', 'BRANCH_ADMIN', 'STAFF']
    : ['STAFF'];

  const mutation = useMutation({
    mutationFn: (values: UserFormValues) => {
      const payload = {
        username: values.username.trim(),
        email: values.email.trim(),
        first_name: values.first_name?.trim() ?? '',
        last_name: values.last_name?.trim() ?? '',
        role: values.role,
        is_active: values.is_active,
        branch_ids: values.branch_ids,
        ...(values.password ? { password: values.password } : {}),
      };
      return user ? usersApi.update(user.id, payload) : usersApi.create(payload);
    },
    onSuccess: () => {
      toast.success(isEditing ? 'User updated.' : 'User created.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      onClose();
    },
    onError: (error) => toast.error(extractApiError(error)),
  });

  const onSubmit = (values: UserFormValues) => {
    if (!isEditing && !values.password) {
      setError('password', { message: 'Password is required for new users.' });
      return;
    }
    mutation.mutate(values);
  };

  const toggleBranch = (branchId: number, checked: boolean) => {
    const next = checked
      ? Array.from(new Set([...selectedBranches, branchId]))
      : selectedBranches.filter((id) => id !== branchId);
    setValue('branch_ids', next, { shouldValidate: true });
  };

  return (
    <Modal
      open={open}
      title={user ? 'Edit user' : 'Create user'}
      description="Assign a role and branch access. The backend enforces every permission."
      onClose={onClose}
      busy={mutation.isPending}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit(onSubmit)} loading={mutation.isPending}>
            {user ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(onSubmit)}>
        <FormField label="Username" htmlFor="user-username" error={errors.username?.message} required>
          <Input id="user-username" autoComplete="off" placeholder="e.g. jane.doe" {...register('username')} />
        </FormField>

        <FormField label="Email" htmlFor="user-email" error={errors.email?.message} required>
          <Input id="user-email" type="email" autoComplete="off" placeholder="jane@pharmacy.com" {...register('email')} />
        </FormField>

        <FormField label="First name" htmlFor="user-first-name" error={errors.first_name?.message}>
          <Input id="user-first-name" placeholder="Optional" {...register('first_name')} />
        </FormField>

        <FormField label="Last name" htmlFor="user-last-name" error={errors.last_name?.message}>
          <Input id="user-last-name" placeholder="Optional" {...register('last_name')} />
        </FormField>

        <FormField
          label={isEditing ? 'New password' : 'Password'}
          htmlFor="user-password"
          error={errors.password?.message}
          hint={isEditing ? 'Leave blank to keep the current password.' : 'At least 8 characters.'}
          required={!isEditing}
        >
          <Input id="user-password" type="password" autoComplete="new-password" {...register('password')} />
        </FormField>

        <FormField label="Role" htmlFor="user-role" error={errors.role?.message} required>
          <Select id="user-role" disabled={!actorIsSuperAdmin} {...register('role')}>
            {roleOptions.map((role) => (
              <option key={role} value={role}>
                {roleLabel(role)}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField
          label="Branch access"
          error={errors.branch_ids?.message}
          className="sm:col-span-2"
          hint={
            selectedRole === 'SUPER_ADMIN'
              ? 'Super Admins can access every branch.'
              : 'Select at least one branch this user can access.'
          }
        >
          <div className="grid max-h-44 gap-2 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
            {(branchesQuery.data ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">No branches available for assignment.</p>
            ) : (
              (branchesQuery.data ?? []).map((branch) => (
                <label
                  key={branch.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    checked={selectedBranches.includes(branch.id)}
                    onChange={(event) => toggleBranch(branch.id, event.target.checked)}
                  />
                  <span className="text-xs text-slate-700">
                    {branch.name} <span className="text-slate-400">({branch.code})</span>
                  </span>
                </label>
              ))
            )}
          </div>
        </FormField>

        <div className="sm:col-span-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              {...register('is_active')}
            />
            <span className="text-xs font-medium text-slate-700">User account is active</span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
