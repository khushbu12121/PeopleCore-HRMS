'use client';
import { useRef, useState } from 'react';
import { Check, Download, FileText, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, downloadFile } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import type { LookupEmp } from '@/lib/types';
import { fmtDate, fullName, humanize } from '@/lib/format';
import { Badge, Button, Card, ErrorState, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Table, Td } from '@/components/ui';
import { useToast } from '@/components/toast';

interface Doc { id: string; title: string; type: string; fileName: string | null; storedName: string | null; size: number | null; status: string; uploadedAt: string; employee: { id: string; employeeCode: string; firstName: string; lastName: string } }
const TYPES = ['ID_PROOF', 'CONTRACT', 'CERTIFICATE', 'OFFER_LETTER', 'OTHER'];

export default function DocumentsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useApi<Doc[]>(`/api/documents?${new URLSearchParams({ ...(type && { type }), ...(status && { status }) })}`);
  const people = useApi<LookupEmp[]>(can('HR') ? '/api/employees/lookup' : null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', type: 'ID_PROOF', employeeId: '' });
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const isHR = can('HR');

  const upload = async () => {
    const file = fileRef.current?.files?.[0];
    if (file && file.size > 5 * 1024 * 1024) return toast.error('File must be 5 MB or smaller');
    const fd = new FormData();
    fd.append('title', f.title); fd.append('type', f.type);
    if (f.employeeId) fd.append('employeeId', f.employeeId);
    if (file) fd.append('file', file);
    setBusy(true);
    try { await api('/api/documents', { method: 'POST', body: fd }); toast.success('Document uploaded'); setOpen(false); setF({ title: '', type: 'ID_PROOF', employeeId: '' }); reload(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const setDocStatus = async (d: Doc, s: string) => {
    try { await api(`/api/documents/${d.id}/status`, { method: 'PATCH', json: { status: s } }); toast.success(`Marked ${s.toLowerCase()}`); reload(); } catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (d: Doc) => {
    if (!confirm(`Delete "${d.title}"?`)) return;
    try { await api(`/api/documents/${d.id}`, { method: 'DELETE' }); toast.success('Deleted'); reload(); } catch (e) { toast.error((e as Error).message); }
  };
  const download = async (d: Doc) => { try { await downloadFile(`/api/documents/${d.id}/download`, d.fileName ?? 'document'); } catch (e) { toast.error((e as Error).message); } };

  return (
    <>
      <PageHeader title="Documents" subtitle="Employee documents. Files are kept in local development storage (not production-grade)."
        actions={(user?.employeeId || isHR) && <Button icon={Upload} onClick={() => setOpen(true)}>Upload document</Button>} />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <Select className="w-48" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</Select>
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{['PENDING', 'VERIFIED', 'REJECTED'].map((s) => <option key={s}>{s}</option>)}</Select>
        </div>
        {loading ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : (
          <Table head={['Document', 'Employee', 'Type', 'File', 'Uploaded', 'Status', '']} empty={!data?.length}>
            {data?.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50/60">
                <Td><div className="flex items-center gap-2"><FileText className="h-4 w-4 text-slate-400" /><span className="font-medium text-slate-900">{d.title}</span></div></Td>
                <Td>{fullName(d.employee)} <span className="font-mono text-xs text-slate-400">{d.employee.employeeCode}</span></Td>
                <Td><Badge>{humanize(d.type)}</Badge></Td>
                <Td className="text-xs">{d.storedName ? <button onClick={() => download(d)} className="inline-flex items-center gap-1 text-brand-600 hover:underline"><Download className="h-3.5 w-3.5" />{d.fileName}</button> : <span className="text-slate-400" title="Seeded record with a simulated file reference">{d.fileName ?? '—'} (simulated)</span>}</Td>
                <Td>{fmtDate(d.uploadedAt)}</Td>
                <Td><StatusBadge status={d.status} /></Td>
                <Td className="text-right">{isHR && (
                  <div className="flex justify-end gap-1">
                    {d.status !== 'VERIFIED' && <Button size="sm" variant="ghost" icon={Check} className="text-emerald-600" onClick={() => setDocStatus(d, 'VERIFIED')}>Verify</Button>}
                    {d.status === 'PENDING' && <Button size="sm" variant="ghost" icon={X} className="text-rose-600" onClick={() => setDocStatus(d, 'REJECTED')}>Reject</Button>}
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => remove(d)} />
                  </div>
                )}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload document" footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={f.title.length < 2} onClick={upload}>Upload</Button></>}>
        <div className="grid gap-4">
          {isHR && <Field label="Employee" hint="Leave empty to upload for yourself"><Select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}><option value="">Myself</option>{people.data?.map((p) => <option key={p.id} value={p.id}>{fullName(p)} ({p.employeeCode})</option>)}</Select></Field>}
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. PAN card (synthetic)" /></Field>
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}</Select></Field>
          <Field label="File" hint="PDF, PNG, JPG, TXT or DOCX · max 5 MB · please use non-sensitive sample files"><input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.docx" className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-700" /></Field>
        </div>
      </Modal>
    </>
  );
}
