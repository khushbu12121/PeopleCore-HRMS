'use client';
import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { Paged, useApi } from '@/lib/useApi';
import { fmtDate, fullName, todayISO } from '@/lib/format';
import { Badge, Button, Card, CardHeader, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Tabs, Td, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';

interface LeaveType { id: string; code: string; name: string; annualQuota: number; paid: boolean }
interface Balance { leaveTypeId: string; name: string; paid: boolean; allocated: number; used: number; pending: number; available: number | null }
interface Req { id: string; startDate: string; endDate: string; days: number; reason: string; status: string; decisionNote: string | null; createdAt: string; leaveType: LeaveType; employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } | null }; approver: { firstName: string; lastName: string } | null }

export default function LeavesPage() {
  const { user, can } = useAuth();
  const approver = can('HR', 'MANAGER');
  const [tab, setTab] = useState<'mine' | 'team'>(approver ? 'team' : 'mine');
  const [apply, setApply] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <PageHeader title="Leave" subtitle="Apply for time off and manage approvals."
        actions={<>{approver && user?.employeeId && <Tabs value={tab} onChange={setTab} tabs={[{ value: 'team', label: can('HR') ? 'All requests' : 'Team requests' }, { value: 'mine', label: 'My leave' }]} />}{user?.employeeId && <Button icon={Plus} onClick={() => setApply(true)}>Apply for leave</Button>}</>} />
      {tab === 'mine' && user?.employeeId && <MyBalances key={`b${key}`} />}
      <Requests key={`${tab}${key}`} scope={tab} />
      <ApplyModal open={apply} onClose={() => setApply(false)} onSaved={() => setKey((k) => k + 1)} />
    </>
  );
}

function MyBalances() {
  const { data } = useApi<Balance[]>('/api/leaves/balances');
  if (!data) return null;
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {data.map((b) => (
        <Card key={b.leaveTypeId} className="p-5">
          <div className="flex items-center justify-between"><p className="text-sm text-slate-500">{b.name}</p>{!b.paid && <Badge>Unpaid</Badge>}</div>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{b.paid ? b.available : b.used}<span className="text-sm font-normal text-slate-400">{b.paid ? ` / ${b.allocated} left` : ' taken'}</span></p>
          {b.paid && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-brand-500" style={{ width: `${Math.min(100, ((b.used + b.pending) / Math.max(1, b.allocated)) * 100)}%` }} /></div>}
          <p className="mt-2 text-xs text-slate-500">{b.used} used · {b.pending} pending</p>
        </Card>
      ))}
    </div>
  );
}

function Requests({ scope }: { scope: 'mine' | 'team' }) {
  const toast = useToast();
  const [status, setStatus] = useState(scope === 'team' ? 'PENDING' : '');
  const [page, setPage] = useState(1);
  const [decide, setDecide] = useState<{ req: Req; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const qs = new URLSearchParams({ scope, page: String(page), ...(status && { status }) });
  const { data, loading, error, reload } = useApi<Paged<Req>>(`/api/leaves/requests?${qs}`);

  const submitDecision = async () => {
    if (!decide) return;
    setBusy(true);
    try {
      await api(`/api/leaves/requests/${decide.req.id}/${decide.approve ? 'approve' : 'reject'}`, { method: 'POST', json: { note: note || undefined } });
      toast.success(`Request ${decide.approve ? 'approved' : 'rejected'}`); setDecide(null); setNote(''); reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const cancel = async (r: Req) => {
    try { await api(`/api/leaves/requests/${r.id}/cancel`, { method: 'POST' }); toast.success('Request cancelled'); reload(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <Card>
      <CardHeader title={scope === 'team' ? 'Leave requests' : 'My requests'} subtitle={scope === 'team' ? 'Approve or reject pending requests. Balances are checked server-side.' : undefined}
        action={<Select className="w-40" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].map((s) => <option key={s}>{s}</option>)}</Select>} />
      {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
        <>
          <Table head={[...(scope === 'team' ? ['Employee'] : []), 'Type', 'Dates', 'Days', 'Reason', 'Status', 'Decision', '']} empty={!data.items.length}>
            {data.items.map((r) => (
              <tr key={r.id} className={r.status === 'PENDING' ? 'bg-amber-50/30' : ''}>
                {scope === 'team' && <Td><p className="font-medium text-slate-900">{fullName(r.employee)}</p><p className="text-xs text-slate-500">{r.employee.department?.name}</p></Td>}
                <Td>{r.leaveType.name}</Td>
                <Td>{fmtDate(r.startDate)}{r.startDate !== r.endDate && <> → {fmtDate(r.endDate)}</>}</Td>
                <Td className="tabular-nums">{r.days}</Td>
                <Td className="max-w-[14rem] truncate" title={r.reason}>{r.reason}</Td>
                <Td><StatusBadge status={r.status} /></Td>
                <Td className="text-xs text-slate-500">{r.approver ? `${fullName(r.approver)}${r.decisionNote ? ` · “${r.decisionNote}”` : ''}` : '—'}</Td>
                <Td className="text-right">
                  {r.status === 'PENDING' && scope === 'team' && (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="success" icon={Check} onClick={() => setDecide({ req: r, approve: true })}>Approve</Button>
                      <Button size="sm" variant="secondary" icon={X} onClick={() => setDecide({ req: r, approve: false })}>Reject</Button>
                    </div>
                  )}
                  {r.status === 'PENDING' && scope === 'mine' && <Button size="sm" variant="ghost" onClick={() => cancel(r)}>Cancel</Button>}
                </Td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
        </>
      )}
      <Modal open={!!decide} onClose={() => setDecide(null)} title={decide?.approve ? 'Approve leave request' : 'Reject leave request'}
        footer={<><Button variant="secondary" onClick={() => setDecide(null)}>Cancel</Button><Button variant={decide?.approve ? 'success' : 'danger'} loading={busy} onClick={submitDecision}>{decide?.approve ? 'Approve' : 'Reject'}</Button></>}>
        {decide && <p className="mb-4 text-sm text-slate-600"><b>{fullName(decide.req.employee)}</b> · {decide.req.leaveType.name} · {decide.req.days} day(s), {fmtDate(decide.req.startDate)} – {fmtDate(decide.req.endDate)}</p>}
        <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>
    </Card>
  );
}

function ApplyModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const types = useApi<LeaveType[]>(open ? '/api/leaves/types' : null);
  const balances = useApi<Balance[]>(open ? '/api/leaves/balances' : null);
  const [f, setF] = useState({ leaveTypeId: '', startDate: todayISO(), endDate: todayISO(), reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const bal = balances.data?.find((b) => b.leaveTypeId === f.leaveTypeId);
  const submit = async () => {
    const errs: Record<string, string> = {};
    if (!f.leaveTypeId) errs.leaveTypeId = 'Choose a leave type';
    if (f.endDate < f.startDate) errs.endDate = 'End date must be on or after start date';
    if (f.reason.trim().length < 3) errs.reason = 'Please give a reason';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try { await api('/api/leaves/requests', { method: 'POST', json: f }); toast.success('Leave request submitted'); onSaved(); onClose(); setF({ ...f, reason: '' }); }
    catch (e) { if (e instanceof ApiError) setErrors({ ...e.fieldErrors(), form: e.message }); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Apply for leave" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>Submit request</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Leave type" error={errors.leaveTypeId} className="sm:col-span-2" hint={bal ? (bal.paid ? `${bal.available} of ${bal.allocated} days available (${bal.pending} pending)` : 'Unpaid — deducted from salary') : undefined}>
          <Select value={f.leaveTypeId} onChange={(e) => setF({ ...f, leaveTypeId: e.target.value })}><option value="">Select…</option>{types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        </Field>
        <Field label="Start date" error={errors.startDate}><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
        <Field label="End date" error={errors.endDate}><Input type="date" value={f.endDate} min={f.startDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
        <Field label="Reason" error={errors.reason} className="sm:col-span-2"><Textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        {errors.form && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{errors.form}</p>}
        <p className="text-xs text-slate-400 sm:col-span-2">Weekends are not counted. Overlapping requests and insufficient balances are rejected.</p>
      </div>
    </Modal>
  );
}
