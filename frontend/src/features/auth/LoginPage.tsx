import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ArrowRight, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { FormField } from '../../components/ui/FormField';
import { Input } from '../../components/ui/Input';
import { PageLoader } from '../../components/ui/States';
import { Logo } from '../../components/layout/Logo';
import { extractApiError } from '../../lib/format';
import { useAuth } from './useAuth';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required.'),
  password: z.string().min(1, 'Password is required.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: location.hash === '#demo'
      ? { username: 'portfolio_demo_26', password: 'Showcase-cbe8f7395b61!' }
      : { username: '', password: '' },
  });

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <PageLoader />
      </div>
    );
  }

  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
  }

  const from = (location.state as { from?: string } | null)?.from || '/';

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      await login(values.username.trim(), values.password);
      navigate(from, { replace: true });
    } catch (error) {
      setServerError(extractApiError(error, 'Unable to sign in. Check your credentials and try again.'));
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-[1.05fr_1fr]">
        <div className="relative hidden flex-col justify-between bg-emerald-950 p-8 text-white md:flex">
          <div className="absolute inset-0 opacity-[0.07]" aria-hidden="true">
            <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full border-[24px] border-white" />
            <div className="absolute -bottom-20 -left-20 h-64 w-64 rounded-full border-[28px] border-white" />
          </div>
          <div className="relative">
            <Logo light />
          </div>
          <div className="relative space-y-5">
            <h1 className="text-2xl font-semibold leading-tight">
              Run your pharmacy with clarity and control.
            </h1>
            <p className="text-sm leading-relaxed text-emerald-100/80">
              Manage branches, medicine batches, stock movements, and sales from one clean
              workspace.
            </p>
            <ul className="space-y-2.5 text-sm text-emerald-50/90">
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Role-based access for every team member
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Batch-level inventory and expiry tracking
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Transaction-safe billing and invoices
              </li>
            </ul>
          </div>
          <p className="relative text-[11px] text-emerald-200/60">
            Secure JWT authentication · Built for multi-branch pharmacies
          </p>
        </div>

        <div className="p-6 sm:p-10">
          <div className="mb-8 md:hidden">
            <Logo />
          </div>
          <div className="mb-6">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">Sign in</h2>
            <p className="mt-1 text-sm text-slate-500">
              Use your pharmacy account credentials to continue.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            <FormField label="Username" htmlFor="username" error={errors.username?.message} required>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="username"
                  autoComplete="username"
                  className="pl-9"
                  placeholder="e.g. jane.doe"
                  {...register('username')}
                />
              </div>
            </FormField>

            <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  className="pl-9"
                  placeholder="Enter your password"
                  {...register('password')}
                />
              </div>
            </FormField>

            {serverError ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {serverError}
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              loading={isSubmitting}
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-[11px] text-slate-400">
            PharmacyOS · Internal pharmacy management system
          </p>
        </div>
      </div>
    </div>
  );
}
