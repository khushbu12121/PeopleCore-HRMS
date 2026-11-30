'use client';
import { useState } from 'react';
import { CalendarClock, Moon, Plus, Sun, UserPlus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import type { LookupEmp, Shift } from '@/lib/types';
import { fullName, hours } from '@/lib/format';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader } from '@/components/ui';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

export default function ShiftsPage() { return <RequireRole roles={['HR', 'MANAGER']}><Inner /></RequireRole>; }

function Inner() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Shift[]>('/api/shifts');
  const people = useApi<LookupEmp[]>('/api/employees/lookup');
  const [open, setOpen] = useState(false);
  const [assign, setAssign] = useState<Shift | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [f, setF] = useState({ name: '', startTime: '09:00', endTime: '18:00', graceMinutes: '15' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isHR = can('HR');

  const create = async () => {
    setBusy(true); setErrors({});
    try { await api('/api/shifts', { method: 'POST', json: { ...f, graceMinutes: Number(f.graceMinutes) } }); toast.success('Shift created'); setOpen(false); reload(); }
    catch (e) { if (e instanceof ApiError) setErrors(e.fieldErrors()); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const doAssign = async () => {
    if (!assign) return;
    setBusy(true);
    try { const r = await api<{ updated: number }>(`/api/shifts/${assign.id}/assign`, { method: 'POST', json: { employeeIds: selected } }); toast.success(`${r.updated} employee(s) assigned to ${assign.name}`); setAssign(null); setSelected([]); reload(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const preview = (() => {
    const [sh, sm] = f.startTime.split(':').map(Number); const [eh, em] = f.endTime.split(':').map(Number);
    const s = sh * 60 + sm, e = eh * 60 + em; return { dur: e > s ? e - s : e + 1440 - s, overnight: e <= s };
  })();

  return (
    <>
      <PageHeader title="Shifts" subtitle="Working-hour templates used to determine lateness, half-days and overtime." actions={isHR && <Button icon={Plus} onClick={() => setOpen(true)}>New shift</Button>} />
      {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.length ? <EmptyState title="No shifts configured" icon={CalendarClock} /> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.map((s) => (
            <Card key={s.id} className="p-5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`rounded-lg p-2.5 ${s.overnight ? 'bg-slate-800 text-amber-300' : 'bg-amber-50 text-amber-600'}`}>{s.overnight ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}</div>
                  <div><h3 className="font-semibold text-slate-900">{s.name}</h3><p className="text-sm text-slate-500">{s.startTime} – {s.endTime}</p></div>
                </div>
                {s.overnight && <Badge tone="violet">Overnight</Badge>}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center text-sm">
                <div><p className="text-xs text-slate-500">Duration</p><p className="font-semibold">{hours(s.durationMinutes)}</p></div>
                <div><p className="text-xs text-slate-500">Grace</p><p className="font-semibold">{s.graceMinutes}m</p></div>
                <div><p className="text-xs text-slate-500">Assigned</p><p className="font-semibold">{s.employees.length}</p></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {s.employees.slice(0, 8).map((e) => <Badge key={e.id}>{fullName(e)}</Badge>)}
                {s.employees.length > 8 && <Badge tone="indigo">+{s.employees.length - 8} more</Badge>}
              </div>
              {isHR && <Button className="mt-4 w-full" size="sm" variant="secondary" icon={UserPlus} onClick={() => { setAssign(s); setSelected([]); }}>Assign employees</Button>}
            </Card>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New shift" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} onClick={create}>Create</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Evening" /></Field>
          <Field label="Start time" error={errors.startTime}><Input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
          <Field label="End time" error={errors.endTime}><Input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
          <Field label="Late grace (minutes)"><Input type="number" min={0} max={120} value={f.graceMinutes} onChange={(e) => setF({ ...f, graceMinutes: e.target.value })} /></Field>
          <div className="flex items-end text-sm text-slate-500">Duration: <b className="mx-1 text-slate-800">{hours(preview.dur)}</b>{preview.overnight && <Badge tone="violet">overnight</Badge>}</div>
        </div>
      </Modal>
      <Modal open={!!assign} onClose={() => setAssign(null)} title={`Assign to ${assign?.name ?? ''}`} footer={<><Button variant="secondary" onClick={() => setAssign(null)}>Cancel</Button><Button loading={busy} disabled={!selected.length} onClick={doAssign}>Assign {selected.length || ''}</Button></>}>
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {people.data?.map((p) => (
            <label key={p.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={selected.includes(p.id)} onChange={(e) => setSelected((s) => e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id))} />
              {fullName(p)}<span className="ml-auto font-mono text-xs text-slate-400">{p.employeeCode}</span>
            </label>
          ))}
        </div>
      </Modal>
    </>
  );
}
