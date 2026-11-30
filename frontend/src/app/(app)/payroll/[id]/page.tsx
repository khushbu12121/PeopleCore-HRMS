'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BadgeCheck, Eye, FileText, Play, Search, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmtDateTime, fullName, inr, monthName } from '@/lib/format';
import { Button, Card, CardHeader, ErrorState, Input, Loading, PageHeader, StatCard, StatusBadge, Table, Td } from '@/components/ui';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';
import { Calculator, Users, Wallet, MinusCircle } from 'lucide-react';

interface Entry { id: string; basic: number; allowances: number; bonus: number; overtimePay: number; overtimeMinutes: number; unpaidDays: number; unpaidDeduction: number; gross: number; deductions: number; net: number; employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } | null }; payslip: { id: string; number: string } | null }
interface Run { id: string; periodYear: number; periodMonth: number; status: string; workingDays: number; totalGross: number; totalDeductions: number; totalNet: number; employeeCount: number; processedAt: string | null; paidAt: string | null; entries: Entry[] }
interface Preview { employeeId: string; employeeCode: string; name: string; basic: number; allowances: number; bonus: number; overtimePay: number; unpaidDays: number; unpaidDeduction: number; gross: number; deductions: number; net: number }

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <RequireRole roles={['PAYROLL']}><Inner id={id} /></RequireRole>;
}

function Inner({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  const { data: run, loading, error, reload, setData } = useApi<Run>(`/api/payroll/runs/${id}`);
  const preview = useApi<Preview[]>(run?.status === 'DRAFT' ? `/api/payroll/preview?year=${run.periodYear}&month=${run.periodMonth}` : null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  const process = async () => {
    setBusy(true);
    try {
      const r = await api<Run & { alreadyProcessed: boolean }>(`/api/payroll/runs/${id}/process`, { method: 'POST' });
      setData(r);
      toast.success(r.alreadyProcessed ? 'Already processed — no duplicate entries were created' : `Processed ${r.entries.length} employees, payslips generated`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const pay = async () => {
    if (!confirm('Mark this payroll as paid? This locks the run.')) return;
    setBusy(true);
    try { await api(`/api/payroll/runs/${id}/pay`, { method: 'POST' }); toast.success('Payroll marked as paid'); reload(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm('Delete this draft run?')) return;
    try { await api(`/api/payroll/runs/${id}`, { method: 'DELETE' }); toast.success('Draft deleted'); router.push('/payroll'); } catch (e) { toast.error((e as Error).message); }
  };

  if (loading) return <Loading />;
  if (error || !run) return <ErrorState message={error?.message ?? 'Not found'} />;
  const draft = run.status === 'DRAFT';
  const rows = draft ? (preview.data ?? []) : run.entries;
  const filter = (name: string, code: string) => !q || `${name} ${code}`.toLowerCase().includes(q.toLowerCase());
  const pt = preview.data?.reduce((t, r) => ({ g: t.g + r.gross, d: t.d + r.deductions, n: t.n + r.net }), { g: 0, d: 0, n: 0 });

  return (
    <>
      <Link href="/payroll" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft className="h-4 w-4" />Payroll runs</Link>
      <PageHeader title={`Payroll · ${monthName(run.periodYear, run.periodMonth)}`}
        subtitle={draft ? 'Draft — review the calculated preview below, then process to create entries and payslips.' : `Processed ${fmtDateTime(run.processedAt)}${run.paidAt ? ` · Paid ${fmtDateTime(run.paidAt)}` : ''}`}
        actions={<>
          <StatusBadge status={run.status} />
          {draft && <Button variant="ghost" icon={Trash2} className="text-rose-600" onClick={remove}>Delete draft</Button>}
          <Button icon={Play} loading={busy} onClick={process} variant={draft ? 'primary' : 'secondary'} title="Safe to click repeatedly — processing is idempotent">{draft ? 'Process payroll' : 'Re-run (idempotent)'}</Button>
          {run.status === 'PROCESSED' && <Button variant="success" icon={BadgeCheck} loading={busy} onClick={pay}>Mark as paid</Button>}
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Employees" value={draft ? (preview.data?.length ?? '…') : run.employeeCount} icon={Users} hint={`${run.workingDays} working days`} />
        <StatCard label={draft ? 'Projected gross' : 'Gross pay'} value={inr(draft ? pt?.g : run.totalGross)} icon={Calculator} tone="sky" />
        <StatCard label="Deductions" value={inr(draft ? pt?.d : run.totalDeductions)} icon={MinusCircle} tone="rose" />
        <StatCard label={draft ? 'Projected net' : 'Net pay'} value={inr(draft ? pt?.n : run.totalNet)} icon={Wallet} tone="green" />
      </div>
      <Card>
        <CardHeader title={draft ? 'Calculation preview' : 'Payroll entries'} subtitle="All amounts computed with integer paise arithmetic" action={<div className="relative w-56"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} /></div>} />
        {draft && preview.loading ? <Loading label="Calculating…" /> : (
          <Table head={['Employee', 'Basic', 'Allowances', 'Bonus', 'Overtime', 'Unpaid', 'Gross', 'Deductions', 'Net', ...(draft ? [] : [''])]} empty={!rows.length}>
            {draft ? preview.data?.filter((r) => filter(r.name, r.employeeCode)).map((r) => (
              <tr key={r.employeeId}>
                <Td><p className="font-medium text-slate-900">{r.name}</p><p className="font-mono text-xs text-slate-400">{r.employeeCode}</p></Td>
                <Td className="tabular-nums">{inr(r.basic)}</Td><Td className="tabular-nums">{inr(r.allowances)}</Td><Td className="tabular-nums">{r.bonus ? inr(r.bonus) : '—'}</Td>
                <Td className="tabular-nums">{r.overtimePay ? inr(r.overtimePay) : '—'}</Td><Td className="tabular-nums text-rose-600">{r.unpaidDays ? `${r.unpaidDays}d` : '—'}</Td>
                <Td className="tabular-nums">{inr(r.gross)}</Td><Td className="tabular-nums text-rose-600">{inr(r.deductions)}</Td><Td className="tabular-nums font-semibold">{inr(r.net)}</Td>
              </tr>
            )) : run.entries.filter((e) => filter(fullName(e.employee), e.employee.employeeCode)).map((e) => (
              <tr key={e.id} className="hover:bg-slate-50/60">
                <Td><p className="font-medium text-slate-900">{fullName(e.employee)}</p><p className="text-xs text-slate-400"><span className="font-mono">{e.employee.employeeCode}</span> · {e.employee.department?.name}</p></Td>
                <Td className="tabular-nums">{inr(e.basic)}</Td><Td className="tabular-nums">{inr(e.allowances)}</Td><Td className="tabular-nums">{e.bonus ? inr(e.bonus) : '—'}</Td>
                <Td className="tabular-nums">{e.overtimePay ? inr(e.overtimePay) : '—'}</Td><Td className="tabular-nums text-rose-600">{e.unpaidDays ? `${e.unpaidDays}d (${inr(e.unpaidDeduction)})` : '—'}</Td>
                <Td className="tabular-nums">{inr(e.gross)}</Td><Td className="tabular-nums text-rose-600">{inr(e.deductions)}</Td><Td className="tabular-nums font-semibold">{inr(e.net)}</Td>
                <Td>{e.payslip && <Link href={`/payslips/${e.payslip.id}`}><Button size="sm" variant="ghost" icon={Eye}>Payslip</Button></Link>}</Td>
              </tr>
            ))}
          </Table>
        )}
        {!draft && <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-500"><FileText className="h-3.5 w-3.5" />{run.entries.length} payslips generated · one entry per employee enforced by a unique (runId, employeeId) constraint</div>}
      </Card>
    </>
  );
}
