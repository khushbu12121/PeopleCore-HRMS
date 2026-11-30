'use client';
import { useState } from 'react';
import { ClipboardEdit, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Paged, useApi } from '@/lib/useApi';
import type { LookupEmp } from '@/lib/types';
import { fmtDate, fmtTime, fullName, hours, todayISO } from '@/lib/format';
import { Button, Card, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Tabs, Td, Textarea } from '@/components/ui';
import { CheckInCard } from '@/components/checkin';
import { useToast } from '@/components/toast';

interface Rec { id: string; date: string; checkIn: string | null; checkOut: string | null; status: string; workMinutes: number; overtimeMinutes: number; note: string | null; employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } | null } }
interface Summary { month: string; totals: { present: number; late: number; halfDay: number; absent: number }; rows: { id: string; employeeCode: string; firstName: string; lastName: string; present: number; late: number; halfDay: number; absent: number; workHours: number; overtimeHours: number; attendanceRate: number }[] }

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function AttendancePage() {
  const { user, can } = useAuth();
  const [tab, setTab] = useState<'records' | 'summary'>('records');
  const [mark, setMark] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <PageHeader title="Attendance" subtitle={can('HR') ? 'Organisation-wide attendance records.' : can('MANAGER') ? 'Your and your team’s attendance.' : 'Your attendance history.'}
        actions={<>{<Tabs value={tab} onChange={setTab} tabs={[{ value: 'records', label: 'Daily records' }, { value: 'summary', label: 'Monthly summary' }]} />}{can('HR') && <Button icon={ClipboardEdit} onClick={() => setMark(true)}>Mark attendance</Button>}</>} />
      {user?.employeeId && <div className="mb-6"><CheckInCard onChange={() => setKey((k) => k + 1)} /></div>}
      {tab === 'records' ? <Records key={key} /> : <MonthlySummary />}
      {can('HR') && <MarkModal open={mark} onClose={() => setMark(false)} onSaved={() => setKey((k) => k + 1)} />}
    </>
  );
}

function Records() {
  const { user } = useAuth();
  const [from, setFrom] = useState(daysAgo(14));
  const [to, setTo] = useState(todayISO());
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page), pageSize: '15', ...(from && { from }), ...(to && { to }), ...(status && { status }), ...(q && { q }) });
  const { data, loading, error, reload } = useApi<Paged<Rec>>(`/api/attendance?${qs}`);
  const multi = user?.role !== 'EMPLOYEE';
  return (
    <Card>
      <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-5">
        {multi && <div className="relative lg:col-span-2"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search employee…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>}
        <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} title="From" />
        <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} title="To" />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT'].map((s) => <option key={s}>{s}</option>)}</Select>
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
        <>
          <Table head={[...(multi ? ['Employee', 'Department'] : []), 'Date', 'Check-in', 'Check-out', 'Worked', 'Overtime', 'Status', 'Note']} empty={!data.items.length}>
            {data.items.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50/60">
                {multi && <><Td><p className="font-medium text-slate-900">{fullName(a.employee)}</p><p className="font-mono text-xs text-slate-400">{a.employee.employeeCode}</p></Td><Td>{a.employee.department?.name ?? '—'}</Td></>}
                <Td>{fmtDate(a.date)}</Td><Td>{fmtTime(a.checkIn)}</Td><Td>{a.checkIn && !a.checkOut ? <span className="text-xs text-amber-600">On shift</span> : fmtTime(a.checkOut)}</Td>
                <Td className="tabular-nums">{a.workMinutes ? hours(a.workMinutes) : '—'}</Td>
                <Td className="tabular-nums">{a.overtimeMinutes ? <span className="text-brand-600">+{hours(a.overtimeMinutes)}</span> : '—'}</Td>
                <Td><StatusBadge status={a.status} /></Td><Td className="max-w-[12rem] truncate text-xs text-slate-500">{a.note ?? ''}</Td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
        </>
      )}
    </Card>
  );
}

function MonthlySummary() {
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const { data, loading, error, reload } = useApi<Summary>(`/api/attendance/summary?month=${month}`);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 p-4">
        <Input type="month" className="w-48" value={month} onChange={(e) => setMonth(e.target.value)} />
        {data && <div className="flex flex-wrap gap-4 text-sm text-slate-600">
          <span>Present <b className="text-emerald-600">{data.totals.present}</b></span><span>Late <b className="text-amber-600">{data.totals.late}</b></span>
          <span>Half-day <b className="text-violet-600">{data.totals.halfDay}</b></span><span>Absent <b className="text-rose-600">{data.totals.absent}</b></span>
        </div>}
      </div>
      {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
        <Table head={['Employee', 'Present', 'Late', 'Half-day', 'Absent', 'Hours worked', 'Overtime', 'Attendance rate']} empty={!data.rows.length}>
          {data.rows.map((r) => (
            <tr key={r.id}>
              <Td><span className="font-medium text-slate-900">{fullName(r)}</span> <span className="font-mono text-xs text-slate-400">{r.employeeCode}</span></Td>
              <Td>{r.present}</Td><Td>{r.late}</Td><Td>{r.halfDay}</Td><Td>{r.absent}</Td><Td className="tabular-nums">{r.workHours}h</Td><Td className="tabular-nums">{r.overtimeHours}h</Td>
              <Td><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${r.attendanceRate >= 90 ? 'bg-emerald-500' : r.attendanceRate >= 75 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${r.attendanceRate}%` }} /></div><span className="text-xs tabular-nums">{r.attendanceRate}%</span></div></Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function MarkModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const people = useApi<LookupEmp[]>(open ? '/api/employees/lookup' : null);
  const [f, setF] = useState({ employeeId: '', date: todayISO(), status: 'PRESENT', note: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api('/api/attendance', { method: 'POST', json: { ...f, note: f.note || undefined } }); toast.success('Attendance recorded'); onSaved(); onClose(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Mark / correct attendance" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!f.employeeId} onClick={save}>Save</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Employee" className="sm:col-span-2"><Select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}><option value="">Select…</option>{people.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)} ({p.employeeCode})</option>)}</Select></Field>
        <Field label="Date"><Input type="date" max={todayISO()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        <Field label="Note" className="sm:col-span-2"><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Reason for manual correction" /></Field>
      </div>
    </Modal>
  );
}
