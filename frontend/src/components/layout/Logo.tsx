import { Pill } from 'lucide-react';
import { cn } from '../../lib/cn';

interface LogoProps {
  compact?: boolean;
  light?: boolean;
  className?: string;
}

export function Logo({ compact = false, light = false, className }: LogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
        <Pill className="h-5 w-5" />
      </div>
      {!compact ? (
        <div className="leading-tight">
          <p className={cn('text-sm font-semibold tracking-tight', light ? 'text-white' : 'text-slate-900')}>
            PharmacyOS
          </p>
          <p className={cn('text-[11px]', light ? 'text-emerald-200' : 'text-slate-500')}>
            Pharmacy management
          </p>
        </div>
      ) : null}
    </div>
  );
}
