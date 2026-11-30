'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, ClipboardCheck, Plus, UserCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { fmtDate, fullName } from '@/lib/format';
import { Avatar, Button, Card, EmptyState, ErrorState, Loading, PageHeader, StatusBadge, Tabs } from '@/components/ui';
import { EmployeeFormModal } from '@/components/employee-form';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

interface Row { id: string; firstName: string; lastName: string; employeeCode: string; joiningDate: string; status: string; department: { name: string } | null; designation: { title: string } | null; progress: number; completedTasks: number; totalTasks: number; onboardingTasks: { id: string; title: string; category: string; completed: boolean; completedAt: string | null }[] }

export default function OnboardingPage() {
  return <RequireRole roles={['HR', 'MANAGER']}><Inner /></RequireRole>;
}
function Inner() {
  const { can } = useAuth();
  const toast = useToast();
  const [view, setView] = useState<'active' | 'all'>('active');
  const { data, loading, error, reload, setData } = useApi<Row[]>(`/api/onboarding${view === 'all' ? '?all=true' : ''}`);
  const [add, setAdd] = useState(false);
  const isHR = can('HR');

  const toggle = async (row: Row, taskId: string, completed: boolean) => {
    // optimistic update
    setData((d) => d?.map((r) => r.id !== row.id ? r : (() => {
      const tasks = r.onboardingTasks.map((t) => t.id === taskId ? { ...t, completed } : t);
      const done = tasks.filter((t) => t.completed).length;
      return { ...r, onboardingTasks: tasks, completedTasks: done, progress: Math.round((done / tasks.length) * 100) };
    })()) ?? null);
    try { await api(`/api/onboarding/tasks/${taskId}`, { method: 'PATCH', json: { completed } }); }
    catch (e) { toast.error((e as Error).message); reload(); }
  };
  const complete = async (row: Row) => {
    try { await api(`/api/onboarding/${row.id}/complete`, { method: 'POST' }); toast.success(`${fullName(row)} is now active`); reload(); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Onboarding" subtitle="Track new-hire checklists from offer to first day."
        actions={<>{<Tabs value={view} onChange={setView} tabs={[{ value: 'active', label: 'In progress' }, { value: 'all', label: 'All' }]} />}{isHR && <Button icon={Plus} onClick={() => setAdd(true)}>New hire</Button>}</>} />
      {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.length ? (
        <Card><EmptyState icon={ClipboardCheck} title="No one is onboarding right now" description="Add a new hire with status “Onboarding” to start a checklist." action={isHR && <Button icon={Plus} onClick={() => setAdd(true)}>New hire</Button>} /></Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {data.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-start gap-3">
                <Avatar name={fullName(r)} />
                <div className="flex-1">
                  <Link href={`/employees/${r.id}`} className="font-semibold text-slate-900 hover:text-brand-600">{fullName(r)}</Link>
                  <p className="text-sm text-slate-500">{r.designation?.title ?? '—'} · {r.department?.name ?? '—'} · joined {fmtDate(r.joiningDate)}</p>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex justify-between text-xs"><span className="text-slate-500">{r.completedTasks} of {r.totalTasks} tasks</span><span className="font-semibold text-slate-700">{r.progress}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full transition-all ${r.progress === 100 ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${r.progress}%` }} /></div>
              </div>
              <ul className="mt-4 space-y-1">
                {r.onboardingTasks.map((t) => (
                  <li key={t.id}>
                    <button disabled={!isHR} onClick={() => toggle(r, t.id, !t.completed)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-default">
                      {t.completed ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : <Circle className="h-5 w-5 text-slate-300" />}
                      <span className={t.completed ? 'text-slate-400 line-through' : 'text-slate-700'}>{t.title}</span>
                      <span className="ml-auto text-[11px] uppercase tracking-wide text-slate-400">{t.category.replace('_', ' ')}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {isHR && r.status === 'ONBOARDING' && (
                <div className="mt-4 flex justify-end"><Button size="sm" variant="success" icon={UserCheck} disabled={r.progress < 100} onClick={() => complete(r)}>Complete onboarding</Button></div>
              )}
            </Card>
          ))}
        </div>
      )}
      <EmployeeFormModal open={add} onClose={() => setAdd(false)} onSaved={reload} />
    </>
  );
}
