import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { formatDateTime } from '../../lib/format';
import { roleLabel } from '../../lib/permissions';
import type { Branch, User } from '../../types';

interface BranchDetailModalProps {
  branch: Branch | null;
  users: User[];
  onClose: () => void;
  onEdit: (branch: Branch) => void;
}

export function BranchDetailModal({ branch, users, onClose, onEdit }: BranchDetailModalProps) {
  const assigned = branch ? users.filter((user) => user.branches.some((item) => item.id === branch.id)) : [];

  return (
    <Modal
      open={Boolean(branch)}
      title={branch?.name ?? 'Branch details'}
      description={branch ? `Branch ${branch.code}` : undefined}
      onClose={onClose}
      footer={
        branch ? (
          <>
            <Link to="/users">
              <Button variant="outline" rightIcon={<ArrowUpRight className="h-4 w-4" />}>
                Manage assignments
              </Button>
            </Link>
            <Button onClick={() => onEdit(branch)}>Edit branch</Button>
          </>
        ) : null
      }
    >
      {branch ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={branch.is_active ? 'emerald' : 'neutral'}>
              {branch.is_active ? 'Active' : 'Inactive'}
            </Badge>
            <Badge tone="sky">{branch.code}</Badge>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Phone</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">{branch.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Email</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">{branch.email || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Address</dt>
              <dd className="mt-0.5 text-sm text-slate-700">{branch.address}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Created</dt>
              <dd className="mt-0.5 text-xs text-slate-600">{formatDateTime(branch.created_at)}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-wide text-slate-500">Last updated</dt>
              <dd className="mt-0.5 text-xs text-slate-600">{formatDateTime(branch.updated_at)}</dd>
            </div>
          </dl>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-900">Assigned team</p>
              <span className="text-[11px] text-slate-500">{assigned.length} user(s)</span>
            </div>
            {assigned.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                No users are assigned to this branch yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {assigned.slice(0, 6).map((user) => (
                  <li key={user.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="text-xs font-medium text-slate-900">{user.username}</p>
                      <p className="text-[11px] text-slate-500">{user.email}</p>
                    </div>
                    <Badge tone="neutral">{roleLabel(user.role)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
