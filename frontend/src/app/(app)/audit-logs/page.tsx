'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Paged, useApi } from '@/lib/useApi';
import { fmtDateTime, humanize } from '@/lib/format';
import { Badge, Card, ErrorState, Input, Loading, PageHeader, Pagination, Select, Table, Td } from '@/components/ui';
import { RequireRole } from '@/components/shell';

interface Log { id: string; action: string; entity: string; entityId: string | null; description: string; createdAt: string; user: { email: string; role: string } | null }
const ENTITIES = ['Employee', 'LeaveRequest', 'PayrollRun', 'SalaryComponent', 'User', 'Department', 'Attendance', 'EmployeeDocument', 'PerformanceReview', 'Shift'];
const tone = (a: string) => a.includes('DELETED') || a.includes('DEACTIVATED') || a.includes('REJECTED') ? 'red' : a.includes('SALARY') || a.includes('ROLE') ? 'amber' : a.includes('PAYROLL') ? 'indigo' : a.includes('APPROVED') || a.includes('CREATED') ? 'green' : 'slate';

export default function AuditLogsPage() { return <RequireRole roles={['ADMIN']}><Inner /></RequireRole>; }
function Inner() {
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<Paged<Log>>(`/api/admin/audit-logs?${new URLSearchParams({ page: String(page), ...(q && { q }), ...(entity && { entity }) })}`);
  return (
    <>
      <PageHeader title="Audit logs" subtitle="Immutable record of sensitive actions: employee changes, salary updates, leave decisions, payroll processing and role changes." />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search descriptions…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
          <Select className="sm:w-56" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }}><option value="">All entities</option>{ENTITIES.map((e) => <option key={e}>{e}</option>)}</Select>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : data && (
          <>
            <Table head={['Timestamp', 'User', 'Action', 'Entity', 'Description']} empty={!data.items.length}>
              {data.items.map((l) => (
                <tr key={l.id}>
                  <Td className="text-xs text-slate-500">{fmtDateTime(l.createdAt)}</Td>
                  <Td>{l.user ? <><p className="text-sm">{l.user.email}</p><p className="text-xs text-slate-400">{l.user.role}</p></> : <span className="text-slate-400">system</span>}</Td>
                  <Td><Badge tone={tone(l.action)}>{humanize(l.action)}</Badge></Td>
                  <Td className="text-xs">{l.entity}</Td>
                  <Td className="max-w-md whitespace-normal text-sm">{l.description}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
