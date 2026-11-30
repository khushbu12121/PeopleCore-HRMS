'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Plus, Search, UserX } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { Paged, useApi } from '@/lib/useApi';
import type { Dept, Employee } from '@/lib/types';
import { fmtDate, fullName, inr } from '@/lib/format';
import { Avatar, Button, Card, ErrorState, Input, Loading, PageHeader, Pagination, Select, StatusBadge, Table, Td } from '@/components/ui';
import { EmployeeFormModal } from '@/components/employee-form';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

export default function EmployeesPage() {
  return <RequireRole roles={['HR', 'PAYROLL', 'MANAGER']}><EmployeesInner /></RequireRole>;
}

function EmployeesInner() {
  const { can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState<{ open: boolean; emp?: Employee | null }>({ open: false });
  const qs = new URLSearchParams({ page: String(page), pageSize: '10', ...(q && { q }), ...(dept && { departmentId: dept }), ...(status && { status }) });
  const { data, loading, error, reload } = useApi<Paged<Employee>>(`/api/employees?${qs}`);
  const depts = useApi<Dept[]>('/api/departments');
  const isHR = can('HR');

  const deactivate = async (e: Employee) => {
    if (!confirm(`Deactivate ${fullName(e)}? Their login will be disabled.`)) return;
    try { await api(`/api/employees/${e.id}`, { method: 'DELETE' }); toast.success(`${fullName(e)} deactivated`); reload(); }
    catch (err) { toast.error((err as Error).message); }
  };

  return (
    <>
      <PageHeader title="Employees" subtitle={can('HR', 'PAYROLL') ? 'Manage the employee directory, profiles and compensation.' : 'Your direct reports.'}
        actions={isHR && <Button icon={Plus} onClick={() => setModal({ open: true })}>Add employee</Button>} />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search by name, email or ID…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
          <Select className="md:w-52" value={dept} onChange={(e) => { setDept(e.target.value); setPage(1); }}><option value="">All departments</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
          <Select className="md:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['ACTIVE', 'ONBOARDING', 'INACTIVE', 'TERMINATED'].map((s) => <option key={s}>{s}</option>)}</Select>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
          <>
            <Table head={['Employee', 'ID', 'Department', 'Designation', 'Manager', 'Joined', ...(can('HR', 'PAYROLL') ? ['Basic / month'] : []), 'Status', '']} empty={data.items.length === 0}>
              {data.items.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50/60">
                  <Td><Link href={`/employees/${e.id}`} className="flex items-center gap-3"><Avatar name={fullName(e)} size="sm" /><div><p className="font-medium text-slate-900 hover:text-brand-600">{fullName(e)}</p><p className="text-xs text-slate-500">{e.email}</p></div></Link></Td>
                  <Td className="font-mono text-xs">{e.employeeCode}</Td>
                  <Td>{e.department?.name ?? '—'}</Td>
                  <Td>{e.designation?.title ?? '—'}</Td>
                  <Td>{fullName(e.manager)}</Td>
                  <Td>{fmtDate(e.joiningDate)}</Td>
                  {can('HR', 'PAYROLL') && <Td className="tabular-nums">{inr(e.basicSalary)}</Td>}
                  <Td><StatusBadge status={e.status} /></Td>
                  <Td className="text-right">
                    {isHR && (
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setModal({ open: true, emp: e })}>Edit</Button>
                        {e.status !== 'INACTIVE' && <Button size="sm" variant="ghost" icon={UserX} className="text-rose-600" onClick={() => deactivate(e)}>Deactivate</Button>}
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
      <EmployeeFormModal open={modal.open} employee={modal.emp} onClose={() => setModal({ open: false })} onSaved={reload} />
    </>
  );
}
