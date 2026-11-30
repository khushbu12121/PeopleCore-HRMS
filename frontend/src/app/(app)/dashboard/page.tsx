'use client';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Users, UserCheck, UserPlus, Plane, Activity, Hourglass, Cake, Award, Wallet, FileText, CalendarDays } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';
import { fmtDate, fmtDateTime, humanize, inr } from '@/lib/format';
import { Badge, Card, CardHeader, EmptyState, ErrorState, Loading, PageHeader, StatCard, StatusBadge } from '@/components/ui';
import { CheckInCard } from '@/components/checkin';

const COLORS = ['#6366f1', '#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#64748b'];

interface Summary {
  totals: { totalEmployees: number; activeEmployees: number; newHires: number; onLeaveToday: number; pendingLeaves: number; onboarding: number; presentToday: number; markedToday: number; attendanceRate: number };
  attendanceTrend: { date: string; present: number; late: number; absent: number; halfDay: number }[];
  departments: { name: string; count: number }[];
  recentActivity: { id: string; action: string; description: string; createdAt: string; user: { email: string } | null }[];
  upcoming: { employeeId: string; name: string; kind: 'BIRTHDAY' | 'ANNIVERSARY'; date: string; inDays: number; years: number }[];
  payroll: { period: string; status: string; totalGross: number; totalDeductions: number; totalNet: number; employeeCount: number } | null;
}
interface MyDash {
  attendanceThisMonth: Record<string, number>; pendingLeaves: number;
  balances: { leaveTypeId: string; name: string; paid: boolean; allocated: number; used: number; pending: number; available: number | null }[];
  lastPayslip: { id: string; number: string; net: number; period: string } | null;
}

export default function DashboardPage() {
  const { user } = useAuth();
  return user?.role === 'EMPLOYEE' ? <EmployeeDashboard /> : <OrgDashboard />;
}

function EmployeeDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi<MyDash>('/api/dashboard/me');
  return (
    <>
      <PageHeader title={`Welcome back, ${user?.employee?.firstName ?? ''}`} subtitle="Your attendance, leave and pay at a glance." />
      <div className="space-y-6">
        <CheckInCard onChange={reload} />
        {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Days present (month)" value={(data.attendanceThisMonth.PRESENT ?? 0) + (data.attendanceThisMonth.LATE ?? 0)} icon={UserCheck} tone="green" hint={`${data.attendanceThisMonth.LATE ?? 0} late · ${data.attendanceThisMonth.HALF_DAY ?? 0} half-day`} />
              <StatCard label="Absences (month)" value={data.attendanceThisMonth.ABSENT ?? 0} icon={CalendarDays} tone="rose" />
              <StatCard label="Pending leave requests" value={data.pendingLeaves} icon={Hourglass} tone="amber" hint={<Link href="/leaves" className="text-brand-600 hover:underline">Go to leave →</Link>} />
              <StatCard label="Last net pay" value={data.lastPayslip ? inr(data.lastPayslip.net) : '—'} icon={Wallet} tone="indigo" hint={data.lastPayslip && <Link href={`/payslips/${data.lastPayslip.id}`} className="text-brand-600 hover:underline">{data.lastPayslip.period} payslip →</Link>} />
            </div>
            <Card>
              <CardHeader title="Leave balances" subtitle={`Year ${new Date().getFullYear()}`} />
              <div className="grid gap-4 p-5 sm:grid-cols-3">
                {data.balances.filter((b) => b.paid).map((b) => (
                  <div key={b.leaveTypeId} className="rounded-lg border border-slate-200 p-4">
                    <p className="text-sm text-slate-500">{b.name}</p>
                    <p className="mt-1 text-2xl font-semibold text-slate-900">{b.available}<span className="text-sm font-normal text-slate-400"> / {b.allocated} days</span></p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, ((b.used + b.pending) / Math.max(1, b.allocated)) * 100)}%` }} /></div>
                    <p className="mt-2 text-xs text-slate-500">{b.used} used · {b.pending} pending</p>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </>
  );
}

function OrgDashboard() {
  const { user, can } = useAuth();
  const { data, loading, error, reload } = useApi<Summary>('/api/dashboard/summary');
  if (loading) return <Loading />;
  if (error || !data) return <ErrorState message={error?.message ?? 'No data'} onRetry={reload} />;
  const t = data.totals;
  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Good to see you, ${user?.employee?.firstName ?? 'there'}. Here's what's happening across the organization.`} />
      {user?.employeeId && <div className="mb-6"><CheckInCard onChange={reload} /></div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total employees" value={t.totalEmployees} icon={Users} hint={`${t.activeEmployees} active · ${t.totalEmployees - t.activeEmployees} inactive`} />
        <StatCard label="Active employees" value={t.activeEmployees} icon={UserCheck} tone="green" hint={`${t.onboarding} currently onboarding`} />
        <StatCard label="New hires (30 days)" value={t.newHires} icon={UserPlus} tone="sky" />
        <StatCard label="On leave today" value={t.onLeaveToday} icon={Plane} tone="violet" />
        <StatCard label="Attendance rate (14d)" value={`${t.attendanceRate}%`} icon={Activity} tone="green" hint={`${t.presentToday} checked in today`} />
        <StatCard label="Pending leave requests" value={t.pendingLeaves} icon={Hourglass} tone="amber" hint={<Link href="/leaves" className="text-brand-600 hover:underline">Review requests →</Link>} />
        {data.payroll ? (
          <>
            <StatCard label={`Net payroll · ${data.payroll.period}`} value={inr(data.payroll.totalNet, { compact: true })} icon={Wallet} tone="indigo" hint={<>{data.payroll.employeeCount} employees · <StatusBadge status={data.payroll.status} /></>} />
            <StatCard label="Gross / deductions" value={inr(data.payroll.totalGross, { compact: true })} icon={FileText} tone="rose" hint={`${inr(data.payroll.totalDeductions, { compact: true })} deducted`} />
          </>
        ) : (
          <StatCard label="Onboarding" value={t.onboarding} icon={UserPlus} tone="sky" hint="New hires completing checklists" />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Attendance trend" subtitle="Last 14 days, all employees" />
          <div className="h-72 p-4">
            <ResponsiveContainer>
              <BarChart data={data.attendanceTrend.map((d) => ({ ...d, label: d.date.slice(5) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="present" name="Present" stackId="a" fill="#6366f1" />
                <Bar dataKey="late" name="Late" stackId="a" fill="#f59e0b" />
                <Bar dataKey="halfDay" name="Half-day" stackId="a" fill="#8b5cf6" />
                <Bar dataKey="absent" name="Absent" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <CardHeader title="Department distribution" subtitle="Active headcount" />
          <div className="h-48 p-2">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={data.departments} dataKey="count" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                  {data.departments.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1.5 px-5 pb-5 text-sm">
            {data.departments.map((d, i) => (
              <li key={d.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{d.name}</span>
                <span className="font-medium text-slate-900">{d.count}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Recent activity" subtitle="Latest audited actions" action={can('ADMIN') && <Link href="/audit-logs" className="text-sm text-brand-600 hover:underline">View all</Link>} />
          {data.recentActivity.length === 0 ? <EmptyState title="Activity is visible to HR and administrators" /> : (
            <ul className="divide-y divide-slate-100">
              {data.recentActivity.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                  <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-700">{a.description}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{humanize(a.action)} · {a.user?.email ?? 'system'} · {fmtDateTime(a.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Upcoming celebrations" subtitle="Next 30 days" />
          {data.upcoming.length === 0 ? <EmptyState title="No upcoming events" /> : (
            <ul className="divide-y divide-slate-100">
              {data.upcoming.map((u) => (
                <li key={u.kind + u.employeeId} className="flex items-center gap-3 px-5 py-3">
                  <div className={`rounded-lg p-2 ${u.kind === 'BIRTHDAY' ? 'bg-rose-50 text-rose-500' : 'bg-amber-50 text-amber-600'}`}>{u.kind === 'BIRTHDAY' ? <Cake className="h-4 w-4" /> : <Award className="h-4 w-4" />}</div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-slate-800">{u.name}</p>
                    <p className="text-xs text-slate-500">{u.kind === 'BIRTHDAY' ? 'Birthday' : `${u.years} year work anniversary`} · {fmtDate(u.date)}</p>
                  </div>
                  <Badge tone={u.inDays === 0 ? 'green' : 'slate'}>{u.inDays === 0 ? 'Today' : `in ${u.inDays}d`}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
