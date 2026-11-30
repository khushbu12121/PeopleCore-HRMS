'use client';
import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, Calculator, Clock, TrendingDown, UserPlus, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { Button, Card, CardHeader, ErrorState, Field, Input, Loading, PageHeader, StatCard, Table, Td } from '@/components/ui';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

interface Headcount { total: number; active: number; onboarding: number; inactive: number; new_hires_30d: number; average_tenure_years: number }
interface Dept { department: string; headcount: number; share_percent: number; avg_basic_salary: string }
interface Att { attendance_rate: number; late_rate: number; absence_rate: number; avg_work_hours: number; total_overtime_hours: number; daily: Record<string, number | string>[] }
interface LeaveU { leave_type: string; allocated_days: number; used_days: number; utilization_percent: number; pending_requests: number }
interface Trend { month: string; hires: number; exits: number }
interface Attr { exits: number; average_headcount: number; attrition_rate_percent: number; exits_by_department: Record<string, number> }
interface Cost { period: string; gross: string; deductions: string; net: string; employees: number }
const tip = { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 };
const ax = { fontSize: 12, fill: '#64748b' };

export default function AnalyticsPage() { return <RequireRole roles={['HR', 'MANAGER', 'PAYROLL']}><Inner /></RequireRole>; }

function Inner() {
  const { can } = useAuth();
  const hc = useApi<Headcount>('/api/analytics/headcount');
  const dept = useApi<Dept[]>('/api/analytics/departments');
  const att = useApi<Att>('/api/analytics/attendance?days=30');
  const leave = useApi<LeaveU[]>('/api/analytics/leave-utilization');
  const trend = useApi<Trend[]>('/api/analytics/hiring-trends?months=12');
  const attr = useApi<Attr>('/api/analytics/attrition');
  const cost = useApi<Cost[]>(can('PAYROLL', 'HR') ? '/api/analytics/payroll-cost' : null);
  if (hc.loading) return <Loading label="Loading analytics from the FastAPI service…" />;
  if (hc.error) return <ErrorState message={hc.error.message} onRetry={hc.reload} />;
  return (
    <>
      <PageHeader title="Workforce analytics" subtitle="Computed by the Python FastAPI analytics service from live database data." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active headcount" value={hc.data?.active} icon={Users} hint={`${hc.data?.onboarding} onboarding · avg tenure ${hc.data?.average_tenure_years} yrs`} />
        <StatCard label="New hires (30d)" value={hc.data?.new_hires_30d} icon={UserPlus} tone="sky" />
        <StatCard label="Attrition (12m)" value={`${attr.data?.attrition_rate_percent ?? '—'}%`} icon={TrendingDown} tone="rose" hint={`${attr.data?.exits ?? 0} exits · avg headcount ${attr.data?.average_headcount ?? '—'}`} />
        <StatCard label="Attendance (30d)" value={`${att.data?.attendance_rate ?? '—'}%`} icon={Activity} tone="green" hint={`${att.data?.late_rate}% late · ${att.data?.absence_rate}% absent · ${att.data?.total_overtime_hours}h OT`} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Hiring vs exits" subtitle="Last 12 months" />
          <div className="h-64 p-4"><ResponsiveContainer><BarChart data={trend.data ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="month" tick={ax} tickFormatter={(m) => m.slice(2)} /><YAxis tick={ax} allowDecimals={false} /><Tooltip contentStyle={tip} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="hires" name="Hires" fill="#6366f1" radius={[4, 4, 0, 0]} /><Bar dataKey="exits" name="Exits" fill="#f43f5e" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card><CardHeader title="Daily attendance" subtitle="Last 30 days" />
          <div className="h-64 p-4"><ResponsiveContainer><AreaChart data={att.data?.daily ?? []}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="date" tick={ax} tickFormatter={(d) => String(d).slice(5)} /><YAxis tick={ax} /><Tooltip contentStyle={tip} /><Legend wrapperStyle={{ fontSize: 12 }} /><Area dataKey="PRESENT" name="Present" stackId="1" stroke="#6366f1" fill="#c7d2fe" /><Area dataKey="LATE" name="Late" stackId="1" stroke="#f59e0b" fill="#fde68a" /><Area dataKey="ABSENT" name="Absent" stackId="1" stroke="#f43f5e" fill="#fecdd3" /></AreaChart></ResponsiveContainer></div>
        </Card>
        <Card><CardHeader title="Department distribution" />
          <Table head={['Department', 'Headcount', 'Share', 'Avg basic (₹)']}>{dept.data?.map((d) => <tr key={d.department}><Td className="font-medium">{d.department}</Td><Td>{d.headcount}</Td><Td><div className="flex items-center gap-2"><div className="h-1.5 w-20 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${d.share_percent}%` }} /></div>{d.share_percent}%</div></Td><Td className="tabular-nums">{Number(d.avg_basic_salary).toLocaleString('en-IN')}</Td></tr>)}</Table>
        </Card>
        <Card><CardHeader title="Leave utilization" subtitle={`Year ${new Date().getFullYear()}`} />
          <Table head={['Leave type', 'Allocated', 'Used', 'Utilization', 'Pending']}>{leave.data?.map((l) => <tr key={l.leave_type}><Td className="font-medium">{l.leave_type}</Td><Td>{l.allocated_days}</Td><Td>{l.used_days}</Td><Td>{l.utilization_percent}%</Td><Td>{l.pending_requests}</Td></tr>)}</Table>
        </Card>
        {cost.data && (
          <Card className="lg:col-span-2"><CardHeader title="Payroll cost trend" subtitle="Processed runs (INR)" />
            <div className="h-64 p-4"><ResponsiveContainer><LineChart data={cost.data.map((c) => ({ period: c.period, Gross: Number(c.gross), Net: Number(c.net), Deductions: Number(c.deductions) }))}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" /><XAxis dataKey="period" tick={ax} /><YAxis tick={ax} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} /><Tooltip contentStyle={tip} formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} /><Legend wrapperStyle={{ fontSize: 12 }} /><Line dataKey="Gross" stroke="#6366f1" strokeWidth={2} /><Line dataKey="Net" stroke="#10b981" strokeWidth={2} /><Line dataKey="Deductions" stroke="#f43f5e" strokeWidth={2} /></LineChart></ResponsiveContainer></div>
          </Card>
        )}
      </div>
      {can('PAYROLL', 'HR') && <Simulator lastGross={cost.data?.at(-1)?.gross} />}
    </>
  );
}

function Simulator({ lastGross }: { lastGross?: string }) {
  const toast = useToast();
  const [f, setF] = useState({ increment: '8', hires: '3', basic: '50000', months: '12' });
  const [res, setRes] = useState<Record<string, string | number> | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      setRes(await api('/api/analytics/simulate/payroll', { method: 'POST', json: {
        current_monthly_gross_inr: lastGross ?? '0', increment_percent: f.increment, months: Number(f.months),
        new_hires: Number(f.hires) > 0 ? [{ department: 'Mixed', count: Number(f.hires), monthly_basic_inr: f.basic }] : [],
      } }));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const inr = (v: unknown) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  return (
    <Card className="mt-6"><CardHeader title="Payroll what-if simulator" subtitle="Decimal-safe projection served by FastAPI (Pydantic-validated)" />
      <div className="grid gap-4 p-5 md:grid-cols-5">
        <Field label="Current monthly gross"><Input disabled value={lastGross ? inr(lastGross) : '—'} /></Field>
        <Field label="Salary increment %"><Input type="number" value={f.increment} onChange={(e) => setF({ ...f, increment: e.target.value })} /></Field>
        <Field label="New hires"><Input type="number" value={f.hires} onChange={(e) => setF({ ...f, hires: e.target.value })} /></Field>
        <Field label="Avg basic per hire (₹)"><Input type="number" value={f.basic} onChange={(e) => setF({ ...f, basic: e.target.value })} /></Field>
        <Field label="Months"><Input type="number" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-6 border-t border-slate-100 px-5 py-4">
        <Button icon={Calculator} loading={busy} onClick={run}>Run projection</Button>
        {res && <>
          <div><p className="text-xs text-slate-500">Projected monthly gross</p><p className="font-semibold">{inr(res.projected_monthly_gross_inr)}</p></div>
          <div><p className="text-xs text-slate-500">Increment cost / month</p><p className="font-semibold">{inr(res.increment_cost_inr)}</p></div>
          <div><p className="text-xs text-slate-500">New-hire cost / month</p><p className="font-semibold">{inr(res.new_hire_cost_inr)}</p></div>
          <div><p className="text-xs text-slate-500">Total over {res.months} months</p><p className="font-semibold text-brand-700">{inr(res.projected_period_cost_inr)}</p></div>
        </>}
        <span className="ml-auto flex items-center gap-1 text-xs text-slate-400"><Clock className="h-3.5 w-3.5" />Estimates only</span>
      </div>
    </Card>
  );
}
