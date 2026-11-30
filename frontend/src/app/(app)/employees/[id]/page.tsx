'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail, Phone, Pencil, Plus, Trash2, Building2, CalendarDays, Clock, User } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Paged, useApi } from '@/lib/useApi';
import type { Employee } from '@/lib/types';
import { fmtDate, fmtTime, fullName, hours, humanize, inr } from '@/lib/format';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Loading, Modal, Select, StatusBadge, Table, Tabs, Td } from '@/components/ui';
import { EmployeeFormModal } from '@/components/employee-form';
import { useToast } from '@/components/toast';

interface Component { id: string; name: string; kind: string; calcType: string; value: number }
interface Detail extends Employee {
  shift: { name: string; startTime: string; endTime: string } | null;
  reports: { id: string; firstName: string; lastName: string; employeeCode: string }[];
  onboardingTasks: { id: string; title: string; completed: boolean }[];
  user: { email: string; role: string; isActive: boolean } | null;
  salaryComponents: Component[];
}
type Tab = 'overview' | 'attendance' | 'leave' | 'compensation';

const fmtComp = (c: Component) => c.calcType === 'FIXED' ? inr(c.value) : `${(c.value / 100).toFixed(2)}% of ${c.calcType === 'PERCENT_OF_BASIC' ? 'basic' : 'gross'}`;

export default function EmployeeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, user } = useAuth();
  const { data: e, loading, error, reload } = useApi<Detail>(`/api/employees/${id}`);
  const [tab, setTab] = useState<Tab>('overview');
  const [edit, setEdit] = useState(false);
  if (loading) return <Loading />;
  if (error || !e) return <ErrorState message={error?.message ?? 'Not found'} />;
  const self = user?.employeeId === e.id;
  const showPay = can('HR', 'PAYROLL') || self;

  return (
    <>
      {can('HR', 'PAYROLL', 'MANAGER') && <Link href="/employees" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" />Employees</Link>}
      <Card className="overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-brand-600 via-brand-500 to-violet-500" />
        <div className="flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end">
          <div className="-mt-10 rounded-full ring-4 ring-white"><Avatar name={fullName(e)} size="lg" /></div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold text-slate-900">{fullName(e)}</h1><StatusBadge status={e.status} />{e.user && <Badge tone="indigo">{e.user.role}</Badge>}</div>
            <p className="text-sm text-slate-500">{e.designation?.title ?? 'No designation'} · {e.department?.name ?? 'No department'} · <span className="font-mono">{e.employeeCode}</span></p>
          </div>
          {can('HR') && <Button variant="secondary" icon={Pencil} onClick={() => setEdit(true)}>Edit profile</Button>}
        </div>
      </Card>

      <div className="my-6"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'attendance', label: 'Attendance' }, { value: 'leave', label: 'Leave' }, ...(showPay ? [{ value: 'compensation' as Tab, label: 'Compensation' }] : [])]} /></div>

      {tab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Employment details" />
            <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              {[
                [Mail, 'Email', e.email], [Phone, 'Phone', e.phone ?? '—'], [CalendarDays, 'Joining date', fmtDate(e.joiningDate)],
                [CalendarDays, 'Date of birth', fmtDate(e.dateOfBirth)], [Building2, 'Department', e.department?.name ?? '—'],
                [User, 'Reports to', e.manager ? <Link key="m" className="text-brand-600 hover:underline" href={`/employees/${e.manager.id}`}>{fullName(e.manager)}</Link> : '—'],
                [Clock, 'Shift', e.shift ? `${e.shift.name} (${e.shift.startTime}–${e.shift.endTime})` : 'Default (09:00–18:00)'],
                [User, 'Login', e.user ? `${e.user.email}${e.user.isActive ? '' : ' (disabled)'}` : 'No account'],
              ].map(([Icon, label, val], i) => {
                const I = Icon as typeof Mail;
                return <div key={i} className="flex gap-3"><I className="mt-0.5 h-4 w-4 text-slate-400" /><div><dt className="text-xs text-slate-500">{label as string}</dt><dd className="text-sm text-slate-800">{val as React.ReactNode}</dd></div></div>;
              })}
            </dl>
          </Card>
          <div className="space-y-6">
            <Card>
              <CardHeader title="Direct reports" subtitle={`${e.reports.length} people`} />
              {e.reports.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No direct reports.</p> : (
                <ul className="divide-y divide-slate-100">{e.reports.map((r) => <li key={r.id}><Link href={`/employees/${r.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50"><Avatar name={fullName(r)} size="sm" /><span className="text-sm">{fullName(r)}</span><span className="ml-auto font-mono text-xs text-slate-400">{r.employeeCode}</span></Link></li>)}</ul>
              )}
            </Card>
            {e.onboardingTasks.length > 0 && (
              <Card>
                <CardHeader title="Onboarding" subtitle={`${e.onboardingTasks.filter((t) => t.completed).length}/${e.onboardingTasks.length} tasks complete`} />
                <ul className="space-y-2 p-5 text-sm">{e.onboardingTasks.map((t) => <li key={t.id} className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${t.completed ? 'bg-emerald-500' : 'bg-slate-300'}`} /><span className={t.completed ? 'text-slate-500 line-through' : ''}>{t.title}</span></li>)}</ul>
              </Card>
            )}
          </div>
        </div>
      )}
      {tab === 'attendance' && <AttendanceTab id={e.id} />}
      {tab === 'leave' && <LeaveTab id={e.id} />}
      {tab === 'compensation' && showPay && <CompensationTab e={e} reload={reload} />}
      <EmployeeFormModal open={edit} employee={e} onClose={() => setEdit(false)} onSaved={reload} />
    </>
  );
}

function AttendanceTab({ id }: { id: string }) {
  const { data, loading } = useApi<Paged<{ id: string; date: string; checkIn: string | null; checkOut: string | null; status: string; workMinutes: number; overtimeMinutes: number }>>(`/api/attendance?employeeId=${id}&pageSize=20`);
  if (loading) return <Loading />;
  return (
    <Card><CardHeader title="Recent attendance" subtitle="Last 20 records" />
      <Table head={['Date', 'Check-in', 'Check-out', 'Worked', 'Overtime', 'Status']} empty={!data?.items.length}>
        {data?.items.map((a) => <tr key={a.id}><Td>{fmtDate(a.date)}</Td><Td>{fmtTime(a.checkIn)}</Td><Td>{fmtTime(a.checkOut)}</Td><Td>{a.workMinutes ? hours(a.workMinutes) : '—'}</Td><Td>{a.overtimeMinutes ? hours(a.overtimeMinutes) : '—'}</Td><Td><StatusBadge status={a.status} /></Td></tr>)}
      </Table>
    </Card>
  );
}

function LeaveTab({ id }: { id: string }) {
  const { data, loading, error } = useApi<{ leaveTypeId: string; name: string; paid: boolean; allocated: number; used: number; pending: number; available: number | null }[]>(`/api/leaves/balances?employeeId=${id}`);
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error.message} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {data?.map((b) => (
        <Card key={b.leaveTypeId} className="p-5">
          <p className="text-sm text-slate-500">{b.name}</p>
          <p className="mt-1 text-2xl font-semibold">{b.paid ? b.available : b.used}<span className="text-sm font-normal text-slate-400">{b.paid ? ` / ${b.allocated} available` : ' days taken'}</span></p>
          <p className="mt-2 text-xs text-slate-500">{b.used} used · {b.pending} pending</p>
        </Card>
      ))}
    </div>
  );
}

function CompensationTab({ e, reload }: { e: Detail; reload: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', kind: 'BONUS', calcType: 'FIXED', value: '' });
  const [busy, setBusy] = useState(false);
  const editable = can('PAYROLL', 'HR');
  const add = async () => {
    setBusy(true);
    try {
      const value = f.calcType === 'FIXED' ? Math.round(Number(f.value) * 100) : Math.round(Number(f.value) * 100);
      await api(`/api/employees/${e.id}/components`, { method: 'POST', json: { ...f, value } });
      toast.success('Component added'); setOpen(false); setF({ name: '', kind: 'BONUS', calcType: 'FIXED', value: '' }); reload();
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  const remove = async (c: Component) => {
    try { await api(`/api/employees/${e.id}/components/${c.id}`, { method: 'DELETE' }); toast.success('Component removed'); reload(); }
    catch (err) { toast.error((err as Error).message); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5"><p className="text-sm text-slate-500">Monthly basic salary</p><p className="mt-1 text-3xl font-semibold tabular-nums">{inr(e.basicSalary)}</p><p className="mt-2 text-xs text-slate-500">Organisation-wide allowances and statutory deductions also apply — see Payroll configuration.</p></Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Employee-specific components" subtitle="Bonuses, extra allowances or deductions for this employee" action={editable && <Button size="sm" icon={Plus} onClick={() => setOpen(true)}>Add</Button>} />
        {e.salaryComponents.length === 0 ? <EmptyState title="No individual components" /> : (
          <Table head={['Name', 'Type', 'Amount', '']}>
            {e.salaryComponents.map((c) => <tr key={c.id}><Td className="font-medium">{c.name}</Td><Td><Badge tone={c.kind === 'DEDUCTION' ? 'red' : 'green'}>{humanize(c.kind)}</Badge></Td><Td className="tabular-nums">{fmtComp(c)}</Td><Td className="text-right">{editable && <Button size="sm" variant="ghost" icon={Trash2} className="text-rose-600" onClick={() => remove(c)}>Remove</Button>}</Td></tr>)}
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Add salary component" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={add} disabled={!f.name || !f.value}>Add component</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} placeholder="e.g. Retention bonus" /></Field>
          <Field label="Kind"><Select value={f.kind} onChange={(x) => setF({ ...f, kind: x.target.value })}><option value="ALLOWANCE">Allowance</option><option value="BONUS">Bonus</option><option value="DEDUCTION">Deduction</option></Select></Field>
          <Field label="Calculation"><Select value={f.calcType} onChange={(x) => setF({ ...f, calcType: x.target.value })}><option value="FIXED">Fixed amount (₹)</option><option value="PERCENT_OF_BASIC">% of basic</option>{f.kind === 'DEDUCTION' && <option value="PERCENT_OF_GROSS">% of gross</option>}</Select></Field>
          <Field label={f.calcType === 'FIXED' ? 'Amount (₹)' : 'Percent (%)'} className="sm:col-span-2"><Input type="number" min={0} step="0.01" value={f.value} onChange={(x) => setF({ ...f, value: x.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
