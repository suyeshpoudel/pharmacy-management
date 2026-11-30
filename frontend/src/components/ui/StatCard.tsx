import type { ReactNode } from 'react';
import { Card } from './Card';
import { cn } from '../../lib/cn';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'emerald' | 'sky' | 'amber' | 'violet';
}

const toneStyles = {
  emerald: 'bg-emerald-50 text-emerald-700',
  sky: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  violet: 'bg-violet-50 text-violet-700',
};

export function StatCard({ label, value, hint, icon, tone = 'emerald' }: StatCardProps) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
        </div>
        {icon ? (
          <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', toneStyles[tone])}>
            {icon}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
