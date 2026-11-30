'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useAuth } from '@/lib/auth';
import type { Dept, Employee, LookupEmp, Shift } from '@/lib/types';
import { Button, Field, Input, Modal, Select } from './ui';
import { useToast } from './toast';

const blank = { firstName: '', lastName: '', email: '', phone: '', dateOfBirth: '', joiningDate: new Date().toISOString().slice(0, 10), status: 'ONBOARDING', salary: '', departmentId: '', designationId: '', managerId: '', shiftId: '', createAccount: true, role: 'EMPLOYEE' };

export function EmployeeFormModal({ open, onClose, onSaved, employee }: { open: boolean; onClose: () => void; onSaved: (e: Employee) => void; employee?: Employee | null }) {
  const { can } = useAuth();
  const toast = useToast();
  const depts = useApi<Dept[]>(open ? '/api/departments' : null);
  const people = useApi<LookupEmp[]>(open ? '/api/employees/lookup' : null);
  const shifts = useApi<Shift[]>(open ? '/api/shifts' : null);
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setF(employee ? {
      ...blank, firstName: employee.firstName, lastName: employee.lastName, email: employee.email, phone: employee.phone ?? '',
      dateOfBirth: employee.dateOfBirth?.slice(0, 10) ?? '', joiningDate: employee.joiningDate.slice(0, 10), status: employee.status,
      salary: employee.basicSalary != null ? String(employee.basicSalary / 100) : '', departmentId: employee.departmentId ?? '',
      designationId: employee.designationId ?? '', managerId: employee.managerId ?? '', shiftId: employee.shiftId ?? '', createAccount: false,
    } : blank);
  }, [open, employee]);

  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value, ...(k === 'departmentId' ? { designationId: '' } : {}) }));
  const designations = depts.data?.find((d) => d.id === f.departmentId)?.designations ?? [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.firstName.trim()) errs.firstName = 'Required';
    if (!f.lastName.trim()) errs.lastName = 'Required';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) errs.email = 'Enter a valid email';
    if (!f.joiningDate) errs.joiningDate = 'Required';
    const salary = Number(f.salary);
    if (!f.salary || isNaN(salary) || salary < 0) errs.basicSalary = 'Enter a valid monthly basic salary';
    if (Object.keys(errs).length) return setErrors(errs);

    const payload = {
      firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone, dateOfBirth: f.dateOfBirth, joiningDate: f.joiningDate,
      status: f.status, basicSalary: Math.round(salary * 100),
      departmentId: f.departmentId || null, designationId: f.designationId || null, managerId: f.managerId || null, shiftId: f.shiftId || null,
      ...(employee ? {} : { createAccount: f.createAccount, role: f.role }),
    };
    setBusy(true);
    try {
      const saved = await api<Employee>(employee ? `/api/employees/${employee.id}` : '/api/employees', { method: employee ? 'PUT' : 'POST', json: payload });
      toast.success(employee ? 'Employee updated' : `Employee ${saved.employeeCode} created${f.createAccount ? ' (login password: Welcome@123)' : ''}`);
      onSaved(saved); onClose();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error((err as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} title={employee ? `Edit ${employee.firstName} ${employee.lastName}` : 'Add employee'} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button form="emp-form" type="submit" loading={busy}>{employee ? 'Save changes' : 'Create employee'}</Button></>}>
      <form id="emp-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="First name *" error={errors.firstName}><Input value={f.firstName} onChange={set('firstName')} /></Field>
        <Field label="Last name *" error={errors.lastName}><Input value={f.lastName} onChange={set('lastName')} /></Field>
        <Field label="Work email *" error={errors.email}><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Phone" error={errors.phone}><Input value={f.phone} onChange={set('phone')} placeholder="+91 98xxxxxxxx" /></Field>
        <Field label="Date of birth" error={errors.dateOfBirth}><Input type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} /></Field>
        <Field label="Joining date *" error={errors.joiningDate}><Input type="date" value={f.joiningDate} onChange={set('joiningDate')} /></Field>
        <Field label="Department"><Select value={f.departmentId} onChange={set('departmentId')}><option value="">—</option>{depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Designation" error={errors.designationId}><Select value={f.designationId} onChange={set('designationId')} disabled={!f.departmentId}><option value="">—</option>{designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</Select></Field>
        <Field label="Reporting manager" error={errors.managerId}><Select value={f.managerId} onChange={set('managerId')}><option value="">—</option>{people.data?.filter((p) => p.id !== employee?.id).map((p) => <option key={p.id} value={p.id}>{p.firstName} {p.lastName} ({p.employeeCode})</option>)}</Select></Field>
        <Field label="Shift"><Select value={f.shiftId} onChange={set('shiftId')}><option value="">Default (09:00–18:00)</option>{shifts.data?.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}</Select></Field>
        <Field label="Monthly basic salary (₹) *" error={errors.basicSalary} hint="Allowances & deductions are configured in Payroll"><Input type="number" min={0} step="0.01" value={f.salary} onChange={set('salary')} /></Field>
        <Field label="Employment status"><Select value={f.status} onChange={set('status')}>{['ONBOARDING', 'ACTIVE', 'INACTIVE', 'TERMINATED'].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        {!employee && (
          <div className="flex flex-wrap items-end gap-4 rounded-lg bg-slate-50 p-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.createAccount} onChange={set('createAccount')} className="h-4 w-4 rounded border-slate-300 text-brand-600" />Create login account</label>
            {f.createAccount && can('ADMIN') && (
              <Field label="Role" className="w-48"><Select value={f.role} onChange={set('role')}>{['EMPLOYEE', 'MANAGER', 'HR', 'PAYROLL', 'ADMIN'].map((r) => <option key={r}>{r}</option>)}</Select></Field>
            )}
            {f.createAccount && <p className="text-xs text-slate-500">Temporary password: Welcome@123</p>}
          </div>
        )}
      </form>
    </Modal>
  );
}
