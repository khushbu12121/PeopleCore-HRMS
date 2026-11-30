'use client';
import { useState } from 'react';
import { Plus, Star, ThumbsUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import type { Employee, LookupEmp } from '@/lib/types';
import { fmtDate, fullName } from '@/lib/format';
import { Avatar, Button, Card, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Review { id: string; period: string; rating: number; strengths: string; improvements: string; comments: string | null; status: string; createdAt: string; employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } | null }; reviewer: { id: string; firstName: string; lastName: string } }

const Stars = ({ n }: { n: number }) => <span className="flex">{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`h-4 w-4 ${i <= n ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`} />)}</span>;
const LABEL = ['', 'Needs improvement', 'Below expectations', 'Meets expectations', 'Exceeds expectations', 'Outstanding'];

export default function PerformancePage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const [period, setPeriod] = useState('');
  const { data, loading, error, reload } = useApi<Review[]>(`/api/performance${period ? `?period=${period}` : ''}`);
  const [open, setOpen] = useState(false);
  const canReview = can('MANAGER', 'HR');
  const ack = async (r: Review) => {
    try { await api(`/api/performance/${r.id}/acknowledge`, { method: 'POST' }); toast.success('Review acknowledged'); reload(); } catch (e) { toast.error((e as Error).message); }
  };
  const avg = data?.length ? (data.reduce((s, r) => s + r.rating, 0) / data.length).toFixed(1) : '—';
  return (
    <>
      <PageHeader title="Performance reviews" subtitle={`${data?.length ?? 0} reviews · average rating ${avg}`}
        actions={<><Select className="w-36" value={period} onChange={(e) => setPeriod(e.target.value)}><option value="">All periods</option>{['2026-H1', '2026-H2', '2025-H2'].map((p) => <option key={p}>{p}</option>)}</Select>{canReview && <Button icon={Plus} onClick={() => setOpen(true)}>New review</Button>}</>} />
      {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.length ? <Card><EmptyState icon={Star} title="No reviews yet" /></Card> : (
        <div className="grid gap-5 lg:grid-cols-2">
          {data.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-start gap-3">
                <Avatar name={fullName(r.employee)} />
                <div className="flex-1"><p className="font-semibold text-slate-900">{fullName(r.employee)}</p><p className="text-xs text-slate-500">{r.employee.department?.name} · reviewed by {fullName(r.reviewer)} · {fmtDate(r.createdAt)}</p></div>
                <div className="text-right"><span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs">{r.period}</span><div className="mt-1.5"><StatusBadge status={r.status} /></div></div>
              </div>
              <div className="mt-4 flex items-center gap-2"><Stars n={r.rating} /><span className="text-sm font-medium text-slate-700">{r.rating}/5 · {LABEL[r.rating]}</span></div>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg bg-emerald-50/60 p-3"><p className="text-xs font-semibold uppercase text-emerald-700">Strengths</p><p className="mt-1 text-slate-700">{r.strengths}</p></div>
                <div className="rounded-lg bg-amber-50/60 p-3"><p className="text-xs font-semibold uppercase text-amber-700">Areas for improvement</p><p className="mt-1 text-slate-700">{r.improvements}</p></div>
              </div>
              {r.comments && <p className="mt-3 text-sm italic text-slate-500">“{r.comments}”</p>}
              {r.employee.id === user?.employeeId && r.status === 'SUBMITTED' && <div className="mt-4 flex justify-end"><Button size="sm" variant="success" icon={ThumbsUp} onClick={() => ack(r)}>Acknowledge</Button></div>}
            </Card>
          ))}
        </div>
      )}
      {canReview && <ReviewModal open={open} onClose={() => setOpen(false)} onSaved={reload} />}
    </>
  );
}

function ReviewModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { can, user } = useAuth();
  const toast = useToast();
  // Managers may only review direct reports; HR may review anyone
  const team = useApi<{ items: Employee[] }>(open && !can('HR') ? '/api/employees?pageSize=100' : null);
  const all = useApi<LookupEmp[]>(open && can('HR') ? '/api/employees/lookup' : null);
  const options = (can('HR') ? all.data : team.data?.items.filter((e) => e.managerId === user?.employeeId))?.filter((e) => e.id !== user?.employeeId) ?? [];
  const [f, setF] = useState({ employeeId: '', period: '2026-H2', rating: 3, strengths: '', improvements: '', comments: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErrors({});
    try { await api('/api/performance', { method: 'POST', json: { ...f, comments: f.comments || undefined } }); toast.success('Review submitted'); onSaved(); onClose(); }
    catch (e) { if (e instanceof ApiError) setErrors(e.fieldErrors()); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New performance review" wide footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Submit review</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Employee" error={errors.employeeId}><Select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}><option value="">Select…</option>{options.map((o) => <option key={o.id} value={o.id}>{fullName(o)} ({o.employeeCode})</option>)}</Select></Field>
        <Field label="Review period" error={errors.period} hint="e.g. 2026-H2 or 2026-Q4"><Input value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} /></Field>
        <Field label="Rating" className="sm:col-span-2">
          <div className="flex items-center gap-1">{[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" onClick={() => setF({ ...f, rating: i })}><Star className={`h-7 w-7 ${i <= f.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}<span className="ml-2 text-sm text-slate-600">{LABEL[f.rating]}</span></div>
        </Field>
        <Field label="Strengths" error={errors.strengths}><Textarea value={f.strengths} onChange={(e) => setF({ ...f, strengths: e.target.value })} /></Field>
        <Field label="Areas for improvement" error={errors.improvements}><Textarea value={f.improvements} onChange={(e) => setF({ ...f, improvements: e.target.value })} /></Field>
        <Field label="Comments" className="sm:col-span-2"><Textarea value={f.comments} onChange={(e) => setF({ ...f, comments: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
