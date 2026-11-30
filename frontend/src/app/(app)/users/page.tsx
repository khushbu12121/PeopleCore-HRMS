'use client';
import { api } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth, ROLE_LABEL, Role } from '@/lib/auth';
import { fullName } from '@/lib/format';
import { Badge, Card, CardHeader, ErrorState, Loading, PageHeader, Select, Table, Td } from '@/components/ui';
import { RequireRole } from '@/components/shell';
import { useToast } from '@/components/toast';

interface U { id: string; email: string; role: Role; isActive: boolean; employee: { employeeCode: string; firstName: string; lastName: string } | null }
const PERMS: [string, Role[]][] = [
  ['Own profile, attendance, leave, payslips', ['EMPLOYEE', 'MANAGER', 'HR', 'PAYROLL', 'ADMIN']],
  ['Team directory, team attendance, approve team leave', ['MANAGER', 'HR', 'ADMIN']],
  ['Manage employees, departments, onboarding, shifts', ['HR', 'ADMIN']],
  ['Payroll runs, salary components, all payslips', ['PAYROLL', 'ADMIN']],
  ['Workforce analytics', ['MANAGER', 'HR', 'PAYROLL', 'ADMIN']],
  ['Audit logs & role management', ['ADMIN']],
];

export default function UsersPage() { return <RequireRole roles={['ADMIN']}><Inner /></RequireRole>; }
function Inner() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi<U[]>('/api/admin/users');
  const change = async (u: U, role: string) => {
    try { await api(`/api/admin/users/${u.id}/role`, { method: 'PATCH', json: { role } }); toast.success(`${u.email} is now ${ROLE_LABEL[role as Role]}`); reload(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <>
      <PageHeader title="Users & roles" subtitle="Role changes take effect immediately and are recorded in the audit log." />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          {loading ? <Loading /> : error ? <ErrorState message={error.message} /> : (
            <Table head={['Account', 'Employee', 'Status', 'Role']}>
              {data?.map((u) => (
                <tr key={u.id}>
                  <Td className="font-medium">{u.email}</Td>
                  <Td>{u.employee ? <>{fullName(u.employee)} <span className="font-mono text-xs text-slate-400">{u.employee.employeeCode}</span></> : '—'}</Td>
                  <Td><Badge tone={u.isActive ? 'green' : 'slate'}>{u.isActive ? 'Active' : 'Disabled'}</Badge></Td>
                  <Td><Select className="w-44 py-1.5" value={u.role} disabled={u.id === user?.id} onChange={(e) => change(u, e.target.value)}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Permission matrix" subtitle="Enforced by API middleware, mirrored in navigation" />
          <ul className="divide-y divide-slate-100 text-sm">
            {PERMS.map(([p, roles]) => <li key={p} className="px-5 py-3"><p className="text-slate-700">{p}</p><div className="mt-1.5 flex flex-wrap gap-1">{roles.map((r) => <Badge key={r} tone="indigo">{ROLE_LABEL[r]}</Badge>)}</div></li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}
