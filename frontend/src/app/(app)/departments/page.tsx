'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Building2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import type { Dept, LookupEmp } from '@/lib/types';
import { fullName } from '@/lib/format';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { useToast } from '@/components/toast';

export default function DepartmentsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<Dept[]>('/api/departments');
  const people = useApi<LookupEmp[]>('/api/employees/lookup');
  const [modal, setModal] = useState<{ open: boolean; dept?: Dept }>({ open: false });
  const [desig, setDesig] = useState<Dept | null>(null);
  const [f, setF] = useState({ name: '', code: '', description: '', headId: '' });
  const [d, setD] = useState({ title: '', level: '1' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isHR = can('HR');

  const openForm = (dept?: Dept) => {
    setErrors({});
    setF(dept ? { name: dept.name, code: dept.code, description: dept.description ?? '', headId: dept.headId ?? '' } : { name: '', code: '', description: '', headId: '' });
    setModal({ open: true, dept });
  };
  const save = async () => {
    setBusy(true);
    try {
      await api(modal.dept ? `/api/departments/${modal.dept.id}` : '/api/departments', { method: modal.dept ? 'PUT' : 'POST', json: { ...f, headId: f.headId || null } });
      toast.success(modal.dept ? 'Department updated' : 'Department created'); setModal({ open: false }); reload();
    } catch (e) { if (e instanceof ApiError) setErrors(e.fieldErrors()); toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (dept: Dept) => {
    if (!confirm(`Delete ${dept.name}?`)) return;
    try { await api(`/api/departments/${dept.id}`, { method: 'DELETE' }); toast.success('Department deleted'); reload(); } catch (e) { toast.error((e as Error).message); }
  };
  const addDesignation = async () => {
    if (!desig) return;
    setBusy(true);
    try {
      await api('/api/departments/designations', { method: 'POST', json: { title: d.title, level: Number(d.level), departmentId: desig.id } });
      toast.success('Designation added'); setD({ title: '', level: '1' }); setDesig(null); reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const removeDesignation = async (id: string) => {
    try { await api(`/api/departments/designations/${id}`, { method: 'DELETE' }); toast.success('Designation removed'); reload(); } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <>
      <PageHeader title="Organization" subtitle="Departments, department heads, job roles and reporting lines." actions={isHR && <Button icon={Plus} onClick={() => openForm()}>New department</Button>} />
      {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.length ? <EmptyState title="No departments" icon={Building2} /> : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.map((dept) => (
            <Card key={dept.id} className="flex flex-col">
              <div className="flex items-start justify-between p-5">
                <div>
                  <div className="flex items-center gap-2"><h3 className="font-semibold text-slate-900">{dept.name}</h3><Badge tone="indigo">{dept.code}</Badge></div>
                  <p className="mt-1 text-sm text-slate-500">{dept.description}</p>
                </div>
                {isHR && <div className="flex gap-1"><button className="rounded p-1.5 text-slate-400 hover:bg-slate-100" onClick={() => openForm(dept)}><Pencil className="h-4 w-4" /></button><button className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => remove(dept)}><Trash2 className="h-4 w-4" /></button></div>}
              </div>
              <div className="flex items-center gap-6 border-y border-slate-100 bg-slate-50/50 px-5 py-3 text-sm">
                <div className="flex items-center gap-2"><Users className="h-4 w-4 text-slate-400" /><span className="font-semibold">{dept._count.employees}</span><span className="text-slate-500">employees</span></div>
                <div className="flex min-w-0 items-center gap-2">
                  {dept.head ? <><Avatar name={fullName(dept.head)} size="sm" /><div className="min-w-0"><p className="truncate text-xs text-slate-500">Head</p><Link href={`/employees/${dept.head.id}`} className="truncate font-medium text-slate-800 hover:text-brand-600">{fullName(dept.head)}</Link></div></> : <span className="text-slate-400">No head assigned</span>}
                </div>
              </div>
              <div className="flex-1 p-5">
                <div className="mb-2 flex items-center justify-between"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Designations</p>{isHR && <button className="text-xs text-brand-600 hover:underline" onClick={() => setDesig(dept)}>+ Add</button>}</div>
                <ul className="space-y-1.5">
                  {dept.designations.map((ds) => (
                    <li key={ds.id} className="group flex items-center justify-between text-sm">
                      <span className="text-slate-700"><span className="mr-2 inline-block w-6 text-xs text-slate-400">L{ds.level}</span>{ds.title}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-400">{ds._count?.employees ?? 0}{isHR && !ds._count?.employees && <button onClick={() => removeDesignation(ds.id)} className="hidden text-rose-500 group-hover:inline"><Trash2 className="h-3.5 w-3.5" /></button>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={modal.open} onClose={() => setModal({ open: false })} title={modal.dept ? 'Edit department' : 'New department'} footer={<><Button variant="secondary" onClick={() => setModal({ open: false })}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name" error={errors.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Code" error={errors.code}><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="ENG" /></Field>
          <Field label="Description" className="sm:col-span-3"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Department head" className="sm:col-span-3"><Select value={f.headId} onChange={(e) => setF({ ...f, headId: e.target.value })}><option value="">—</option>{people.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)} ({p.employeeCode})</option>)}</Select></Field>
        </div>
      </Modal>
      <Modal open={!!desig} onClose={() => setDesig(null)} title={`Add designation · ${desig?.name ?? ''}`} footer={<><Button variant="secondary" onClick={() => setDesig(null)}>Cancel</Button><Button loading={busy} disabled={d.title.length < 2} onClick={addDesignation}>Add</Button></>}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Title" className="sm:col-span-2"><Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
          <Field label="Level"><Select value={d.level} onChange={(e) => setD({ ...d, level: e.target.value })}>{[1, 2, 3, 4, 5, 6].map((l) => <option key={l}>{l}</option>)}</Select></Field>
        </div>
      </Modal>
    </>
  );
}
