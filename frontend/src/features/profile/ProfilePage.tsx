import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FormField } from '../../components/ui/FormField';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { useToast } from '../../components/ui/useToast';
import { extractApiError, formatDateTime } from '../../lib/format';
import { isSuperAdmin, roleLabel, userDisplayName, userInitials } from '../../lib/permissions';
import type { UserRole } from '../../types';
import { useAuth } from '../auth/useAuth';

type RoleRequest = { id: number; username: string; current_role: UserRole; requested_role: UserRole; reason: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'; created_at: string; reviewed_at: string | null; reviewed_by_username: string | null };
const roles: UserRole[] = ['STAFF', 'BRANCH_ADMIN', 'SUPER_ADMIN'];

export function ProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState(user?.username ?? '');
  const [usernamePassword, setUsernamePassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestedRole, setRequestedRole] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<RoleRequest | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ item: RoleRequest; decision: 'approve' | 'reject' } | null>(null);
  const requests = useQuery({ queryKey: ['role-requests', 'mine'], queryFn: async () => (await apiClient.get<RoleRequest[]>('/role-requests/')).data });
  const reviews = useQuery({ queryKey: ['role-requests', 'pending'], enabled: isSuperAdmin(user), queryFn: async () => (await apiClient.get<RoleRequest[]>('/role-requests/?review=pending')).data });
  const pending = requests.data?.some((item) => item.status === 'PENDING');
  const handleError = (err: unknown) => setError(extractApiError(err));

  const usernameMutation = useMutation({
    mutationFn: () => apiClient.patch('/auth/me/username/', { username: username.trim(), current_password: usernamePassword }),
    onSuccess: async () => { setUsernamePassword(''); await refreshUser(); toast.success('Username updated.'); },
    onError: handleError,
  });
  const passwordMutation = useMutation({
    mutationFn: () => apiClient.post('/auth/me/password/', { current_password: currentPassword, new_password: newPassword }),
    onSuccess: async () => { await logout(); navigate('/login', { replace: true }); toast.success('Password changed. Sign in with your new password.'); },
    onError: handleError,
  });
  const requestMutation = useMutation({
    mutationFn: () => apiClient.post('/role-requests/', { requested_role: requestedRole, reason: reason.trim() }),
    onSuccess: () => { setReason(''); setRequestedRole(''); void queryClient.invalidateQueries({ queryKey: ['role-requests'] }); toast.success('Role change request submitted.'); },
    onError: handleError,
  });
  const cancelMutation = useMutation({
    mutationFn: (id: number) => apiClient.post(`/role-requests/${id}/cancel/`),
    onSuccess: () => { setCancelTarget(null); void queryClient.invalidateQueries({ queryKey: ['role-requests'] }); toast.success('Request cancelled.'); },
    onError: (err) => { setCancelTarget(null); handleError(err); },
  });
  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: 'approve' | 'reject' }) => apiClient.post(`/role-requests/${id}/review/`, { decision }),
    onSuccess: () => { setReviewTarget(null); void queryClient.invalidateQueries({ queryKey: ['role-requests'] }); void queryClient.invalidateQueries({ queryKey: ['users'] }); toast.success('Request reviewed.'); },
    onError: (err) => { setReviewTarget(null); handleError(err); },
  });
  if (!user) return null;
  const submit = (event: FormEvent, action: () => void) => { event.preventDefault(); setError(''); action(); };

  return <div>
    <PageHeader title="My profile" description="Manage your account details and access requests." />
    <div className="mb-5 flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-lg font-semibold text-emerald-700">{userInitials(user)}</div>
      <div><h2 className="text-base font-semibold text-slate-900">{userDisplayName(user)}</h2><p className="text-sm text-slate-500">@{user.username} · {roleLabel(user.role)}</p></div>
    </div>
    {error ? <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div> : null}
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card><CardHeader title="Username" description="Your username is used to sign in." /><CardContent>
        <form className="space-y-4" onSubmit={(e) => submit(e, () => usernameMutation.mutate())}>
          <FormField label="Username" htmlFor="profile-username" required><Input id="profile-username" value={username} onChange={(e) => setUsername(e.target.value)} required maxLength={150} autoComplete="username" /></FormField>
          <FormField label="Current password" htmlFor="username-password" required><Input id="username-password" type="password" value={usernamePassword} onChange={(e) => setUsernamePassword(e.target.value)} required autoComplete="current-password" /></FormField>
          <Button type="submit" loading={usernameMutation.isPending} disabled={!username.trim() || username.trim() === user.username}>Save username</Button>
        </form>
      </CardContent></Card>
      <Card><CardHeader title="Change password" description="After changing your password, sign in again." /><CardContent>
        <form className="space-y-4" onSubmit={(e) => submit(e, () => { if (newPassword !== confirmPassword) { setError('New passwords do not match.'); return; } passwordMutation.mutate(); })}>
          <FormField label="Current password" htmlFor="current-password" required><Input id="current-password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" /></FormField>
          <FormField label="New password" htmlFor="new-password" required hint="Use at least 8 characters and avoid common passwords."><Input id="new-password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} autoComplete="new-password" /></FormField>
          <FormField label="Confirm new password" htmlFor="confirm-password" required><Input id="confirm-password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" /></FormField>
          <Button type="submit" loading={passwordMutation.isPending}>Change password</Button>
        </form>
      </CardContent></Card>
      <Card><CardHeader title="Request a role change" description="A super administrator must review your request. Your access stays the same until approval." /><CardContent>
        {requests.isLoading ? <p className="text-sm text-slate-500">Loading requests…</p> : requests.isError ? <p role="alert" className="text-sm text-rose-700">Could not load your requests. <button type="button" className="underline" onClick={() => void requests.refetch()}>Try again</button></p> : <>
          {pending ? <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">You already have a request awaiting review.</p> : <form className="space-y-4" onSubmit={(e) => submit(e, () => requestMutation.mutate())}>
            <FormField label="Requested role" htmlFor="requested-role" required><Select id="requested-role" value={requestedRole} onChange={(e) => setRequestedRole(e.target.value)} required><option value="">Select a role</option>{roles.filter((role) => role !== user.role).map((role) => <option value={role} key={role}>{roleLabel(role)}</option>)}</Select></FormField>
            <FormField label="Reason" htmlFor="role-reason" required><Textarea id="role-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={1000} placeholder="Explain why you need this role" /></FormField>
            <Button type="submit" loading={requestMutation.isPending} disabled={!reason.trim()}>Submit request</Button>
          </form>}
          {requests.data?.length ? <div className="mt-5 border-t border-slate-100 pt-4"><h3 className="text-sm font-semibold">Your requests</h3><ul className="mt-2 space-y-2">{requests.data.map((item) => <li key={item.id} className="rounded-lg bg-slate-50 p-3 text-sm"><span className="font-medium">{roleLabel(item.requested_role)}</span><span className="text-slate-500"> · {item.status.toLowerCase()} · {formatDateTime(item.created_at)}</span>{item.status === 'PENDING' ? <button type="button" className="ml-2 font-medium text-emerald-700 hover:underline" onClick={() => setCancelTarget(item)}>Cancel request</button> : null}</li>)}</ul></div> : null}
        </>}
      </CardContent></Card>
      {isSuperAdmin(user) ? <Card><CardHeader title="Role requests to review" description="Only super administrators can approve or reject these requests." /><CardContent>
        {reviews.isLoading ? <p className="text-sm text-slate-500">Loading requests…</p> : reviews.isError ? <p role="alert" className="text-sm text-rose-700">Could not load requests. <button type="button" className="underline" onClick={() => void reviews.refetch()}>Try again</button></p> : !reviews.data?.length ? <p className="text-sm text-slate-500">No requests awaiting review.</p> : <ul className="space-y-3">{reviews.data.map((item) => <li key={item.id} className="rounded-lg border border-slate-200 p-3"><p className="text-sm font-semibold">{item.username}: {roleLabel(item.current_role)} → {roleLabel(item.requested_role)}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{item.reason}</p><p className="mt-1 text-xs text-slate-500">Requested {formatDateTime(item.created_at)}</p><div className="mt-3 flex gap-2"><Button size="sm" loading={reviewMutation.isPending} onClick={() => setReviewTarget({ item, decision: 'approve' })}>Approve</Button><Button size="sm" variant="outline" disabled={reviewMutation.isPending} onClick={() => setReviewTarget({ item, decision: 'reject' })}>Reject</Button></div></li>)}</ul>}
      </CardContent></Card> : null}
    </div>
    <ConfirmDialog open={cancelTarget !== null} title="Cancel role request?" message="Your current access will remain unchanged. You can submit another request later." confirmLabel="Cancel request" loading={cancelMutation.isPending} onCancel={() => setCancelTarget(null)} onConfirm={() => { if (cancelTarget) { setError(''); cancelMutation.mutate(cancelTarget.id); } }} />
    <ConfirmDialog open={reviewTarget !== null} title={reviewTarget?.decision === 'approve' ? 'Approve role change?' : 'Reject role change?'} message={reviewTarget ? `${reviewTarget.decision === 'approve' ? 'Approve' : 'Reject'} ${reviewTarget.item.username}’s request for ${roleLabel(reviewTarget.item.requested_role)}?${reviewTarget.decision === 'approve' ? ' Their access will change immediately.' : ''}` : ''} confirmLabel={reviewTarget?.decision === 'approve' ? 'Approve request' : 'Reject request'} loading={reviewMutation.isPending} onCancel={() => setReviewTarget(null)} onConfirm={() => { if (reviewTarget) { setError(''); reviewMutation.mutate({ id: reviewTarget.item.id, decision: reviewTarget.decision }); } }} />
  </div>;
}
