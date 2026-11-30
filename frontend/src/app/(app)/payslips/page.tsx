'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Eye, FileText, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/useApi';
import { fmtDate, fullName, inr, monthName } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, Input, Loading, PageHeader, StatusBadge, Table, Tabs, Td } from '@/components/ui';

export interface PayslipRow { id: string; number: string; issuedAt: string; entry: { employeeId: string; gross: number; deductions: number; net: number; run: { periodYear: number; periodMonth: number; status: string }; employee: { employeeCode: string; firstName: string; lastName: string; department: { name: string } | null } } }

export default function PayslipsPage() {
  const { can, user } = useAuth();
  const all = can('PAYROLL', 'HR');
  const [scope, setScope] = useState<'all' | 'mine'>(all ? 'all' : 'mine');
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useApi<PayslipRow[]>(`/api/payslips?scope=${scope}${q && scope === 'all' ? `&q=${encodeURIComponent(q)}` : ''}`);
  return (
    <>
      <PageHeader title="Payslips" subtitle={scope === 'mine' ? 'Your monthly payslips.' : 'All generated payslips (latest 200).'}
        actions={all && user?.employeeId && <Tabs value={scope} onChange={setScope} tabs={[{ value: 'all', label: 'All employees' }, { value: 'mine', label: 'My payslips' }]} />} />
      <Card>
        {scope === 'all' && <div className="border-b border-slate-100 p-4"><div className="relative max-w-sm"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><Input className="pl-9" placeholder="Search employee…" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>}
        {loading && !data ? <Loading /> : error ? <ErrorState message={error.message} onRetry={reload} /> : !data?.length ? <EmptyState icon={FileText} title="No payslips yet" description="Payslips appear once a payroll run has been processed." /> : (
          <Table head={['Payslip #', ...(scope === 'all' ? ['Employee'] : []), 'Period', 'Gross', 'Deductions', 'Net pay', 'Run status', 'Issued', '']}>
            {data.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/60">
                <Td className="font-mono text-xs">{p.number}</Td>
                {scope === 'all' && <Td><span className="font-medium text-slate-900">{fullName(p.entry.employee)}</span> <span className="text-xs text-slate-400">{p.entry.employee.department?.name}</span></Td>}
                <Td>{monthName(p.entry.run.periodYear, p.entry.run.periodMonth)}</Td>
                <Td className="tabular-nums">{inr(p.entry.gross)}</Td><Td className="tabular-nums text-rose-600">{inr(p.entry.deductions)}</Td><Td className="tabular-nums font-semibold">{inr(p.entry.net)}</Td>
                <Td><StatusBadge status={p.entry.run.status} /></Td><Td>{fmtDate(p.issuedAt)}</Td>
                <Td className="text-right"><Link href={`/payslips/${p.id}`}><Button size="sm" variant="secondary" icon={Eye}>View</Button></Link></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
