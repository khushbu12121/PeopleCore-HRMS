'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calculator, Play, Plus, Settings2, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { humanize, inr, monthName } from '@/lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatCard, StatusBadge, Table, Tabs, Td } from '@/components/ui';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

interface Run { id: string; periodYear: number; periodMonth: number; status: string; workingDays: number; totalGross: number; totalDeductions: number; totalNet: number; employeeCount: number; processedAt: string | null }
interface Comp { id: string; name: string; kind: string; calcType: string; value: number; active: boolean; employee: { employeeCode: string; firstName: string; lastName: string } | null }

export default function PayrollPage() { return <RequireRole roles={['PAYROLL']}><Inner /></RequireRole>; }

function Inner() {
  const [tab, setTab] = useState<'runs' | 'config'>('runs');
  return (
    <>
      <PageHeader title="Payroll" subtitle="Create, process and pay monthly payroll runs. Processing is idempotent per period."
        actions={<Tabs value={tab} onChange={setTab} tabs={[{ value: 'runs', label: 'Payroll runs' }, { value: 'config', label: 'Salary components' }]} />} />
      {tab === 'runs' ? <Runs /> : <Config />}
    </>
  );
}

function Runs() {
  const router = useRouter();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Run[]>('/api/payroll/runs');
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [p, setP] = useState({ year: String(now.getFullYear()), month: String(now.getMonth() + 1) });
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const r = await api<Run & { created: boolean }>('/api/payroll/runs', { method: 'POST', json: { year: Number(p.year), month: Number(p.month) } });
      toast.success(r.created ? 'Payroll run created' : 'A run for this period already exists — opening it');
      router.push(`/payroll/${r.id}`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  const last = data?.find((r) => r.status !== 'DRAFT');
  return (
    <>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Payroll runs" value={data?.length ?? 0} icon={Wallet} />
        <StatCard label={`Last gross${last ? ` · ${last.periodYear}-${String(last.periodMonth).padStart(2, '0')}` : ''}`} value={inr(last?.totalGross, { compact: true })} icon={Calculator} tone="sky" />
        <StatCard label="Last deductions" value={inr(last?.totalDeductions, { compact: true })} icon={Calculator} tone="rose" />
        <StatCard label="Last net pay" value={inr(last?.totalNet, { compact: true })} icon={Wallet} tone="green" hint={last && `${last.employeeCount} employees`} />
      </div>
      <Card>
        <CardHeader title="Payroll runs" action={<Button size="sm" icon={Plus} onClick={() => setOpen(true)}>New payroll run</Button>} />
        {!data?.length ? <EmptyState title="No payroll runs yet" icon={Wallet} /> : (
          <Table head={['Period', 'Status', 'Employees', 'Working days', 'Gross', 'Deductions', 'Net', '']}>
            {data.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/60">
                <Td className="font-medium text-slate-900">{monthName(r.periodYear, r.periodMonth)}</Td>
                <Td><StatusBadge status={r.status} /></Td><Td>{r.employeeCount || '—'}</Td><Td>{r.workingDays}</Td>
                <Td className="tabular-nums">{r.status === 'DRAFT' ? '—' : inr(r.totalGross)}</Td>
                <Td className="tabular-nums text-rose-600">{r.status === 'DRAFT' ? '—' : inr(r.totalDeductions)}</Td>
                <Td className="tabular-nums font-semibold">{r.status === 'DRAFT' ? '—' : inr(r.totalNet)}</Td>
                <Td className="text-right"><Link href={`/payroll/${r.id}`}><Button size="sm" variant={r.status === 'DRAFT' ? 'primary' : 'secondary'} icon={r.status === 'DRAFT' ? Play : undefined}>{r.status === 'DRAFT' ? 'Review & process' : 'View'}</Button></Link></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="New payroll run" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={create}>Create run</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Month"><Select value={p.month} onChange={(e) => setP({ ...p, month: e.target.value })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Date(2000, i, 1).toLocaleString('en', { month: 'long' })}</option>)}</Select></Field>
          <Field label="Year"><Input type="number" value={p.year} onChange={(e) => setP({ ...p, year: e.target.value })} /></Field>
        </div>
        <p className="mt-3 text-xs text-slate-500">Only one run can exist per period (enforced by a database unique constraint). Creating an existing period simply opens it.</p>
      </Modal>
    </>
  );
}

function Config() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Comp[]>('/api/payroll/components');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_BASIC', value: '' });
  const [busy, setBusy] = useState(false);
  const fmt = (c: Comp) => c.calcType === 'FIXED' ? inr(c.value) : `${(c.value / 100).toFixed(2)}% of ${c.calcType === 'PERCENT_OF_BASIC' ? 'basic' : 'gross'}`;
  const save = async () => {
    setBusy(true);
    try { await api('/api/payroll/components', { method: 'POST', json: { ...f, value: Math.round(Number(f.value) * 100) } }); toast.success('Component created'); setOpen(false); reload(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const toggle = async (c: Comp) => {
    try { await api(`/api/payroll/components/${c.id}`, { method: 'PUT', json: { name: c.name, kind: c.kind, calcType: c.calcType, value: c.value, active: !c.active } }); reload(); }
    catch (e) { toast.error((e as Error).message); }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorState message={error.message} onRetry={reload} />;
  const global = data?.filter((c) => !c.employee) ?? [];
  const individual = data?.filter((c) => c.employee) ?? [];
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Organisation-wide components" subtitle="Applied to every employee in each run. Changes affect future runs only." action={<Button size="sm" icon={Settings2} onClick={() => setOpen(true)}>Add component</Button>} />
        <Table head={['Component', 'Kind', 'Calculation', 'Status', '']}>
          {global.map((c) => (
            <tr key={c.id}><Td className="font-medium">{c.name}</Td><Td><Badge tone={c.kind === 'DEDUCTION' ? 'red' : c.kind === 'BONUS' ? 'violet' : 'green'}>{humanize(c.kind)}</Badge></Td><Td className="tabular-nums">{fmt(c)}</Td><Td><Badge tone={c.active ? 'green' : 'slate'}>{c.active ? 'Active' : 'Disabled'}</Badge></Td><Td className="text-right"><Button size="sm" variant="ghost" onClick={() => toggle(c)}>{c.active ? 'Disable' : 'Enable'}</Button></Td></tr>
          ))}
        </Table>
      </Card>
      <Card>
        <CardHeader title="Employee-specific components" subtitle="Managed from each employee’s Compensation tab" />
        <Table head={['Employee', 'Component', 'Kind', 'Calculation']} empty={!individual.length}>
          {individual.map((c) => <tr key={c.id}><Td>{c.employee!.firstName} {c.employee!.lastName} <span className="font-mono text-xs text-slate-400">{c.employee!.employeeCode}</span></Td><Td>{c.name}</Td><Td><Badge tone={c.kind === 'DEDUCTION' ? 'red' : 'violet'}>{humanize(c.kind)}</Badge></Td><Td className="tabular-nums">{fmt(c)}</Td></tr>)}
        </Table>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Add salary component" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={!f.name || !f.value} onClick={save}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Kind"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, calcType: e.target.value !== 'DEDUCTION' && f.calcType === 'PERCENT_OF_GROSS' ? 'FIXED' : f.calcType })}><option value="ALLOWANCE">Allowance</option><option value="BONUS">Bonus</option><option value="DEDUCTION">Deduction</option></Select></Field>
          <Field label="Calculation"><Select value={f.calcType} onChange={(e) => setF({ ...f, calcType: e.target.value })}><option value="FIXED">Fixed (₹)</option><option value="PERCENT_OF_BASIC">% of basic</option>{f.kind === 'DEDUCTION' && <option value="PERCENT_OF_GROSS">% of gross</option>}</Select></Field>
          <Field label={f.calcType === 'FIXED' ? 'Amount (₹)' : 'Percent (%)'} className="sm:col-span-2"><Input type="number" min={0} step="0.01" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
