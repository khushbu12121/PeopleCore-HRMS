import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { ah, badRequest, forbidden, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { audit } from '../lib/audit';
import { pageParams, paged } from '../lib/paginate';
import { teamIds } from '../lib/scope';
import { dateOnly } from '../lib/dates';
import { formatPaise } from '../lib/money';

const r = Router();

export const ONBOARDING_TEMPLATE = [
  { category: 'PERSONAL_INFO', title: 'Complete personal information' },
  { category: 'DOCUMENTS', title: 'Submit ID proof & signed contract' },
  { category: 'EQUIPMENT', title: 'Issue laptop & equipment' },
  { category: 'ORIENTATION', title: 'Attend HR orientation' },
  { category: 'ACCOUNT_SETUP', title: 'Set up email & system accounts' },
];

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const employeeSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email: z.string().trim().toLowerCase().email('Invalid email'),
  phone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/, 'Invalid phone number').optional().or(z.literal('').transform(() => undefined)),
  dateOfBirth: dateStr.optional().or(z.literal('').transform(() => undefined)),
  joiningDate: dateStr,
  status: z.enum(['ONBOARDING', 'ACTIVE', 'INACTIVE', 'TERMINATED']).default('ACTIVE'),
  basicSalary: z.number().int('Salary must be in whole paise').min(0).max(100_000_000_00),
  departmentId: z.string().optional().nullable(),
  designationId: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  shiftId: z.string().optional().nullable(),
});
const createSchema = employeeSchema.extend({
  createAccount: z.boolean().default(false),
  role: z.enum(['EMPLOYEE', 'MANAGER', 'HR', 'PAYROLL', 'ADMIN']).default('EMPLOYEE'),
  password: z.string().min(8).optional(),
});

const listInclude = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  manager: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.EmployeeInclude;

function hideSalary<T extends { basicSalary?: number }>(e: T, role: string): T {
  if (['ADMIN', 'HR', 'PAYROLL'].includes(role)) return e;
  const { basicSalary: _omit, ...rest } = e;
  return rest as T;
}

/** Lightweight list for dropdowns (names only) */
r.get('/lookup', ah(async (_req, res) => {
  const list = await prisma.employee.findMany({
    where: { status: { in: ['ACTIVE', 'ONBOARDING'] } },
    select: { id: true, employeeCode: true, firstName: true, lastName: true, departmentId: true },
    orderBy: { firstName: 'asc' },
  });
  res.json(list);
}));

r.get('/', requireRole('HR', 'PAYROLL', 'MANAGER'), ah(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req);
  const q = String(req.query.q ?? '').trim();
  const where: Prisma.EmployeeWhereInput = {};
  if (q) where.OR = [
    { firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } },
    { email: { contains: q, mode: 'insensitive' } }, { employeeCode: { contains: q, mode: 'insensitive' } },
  ];
  if (req.query.departmentId) where.departmentId = String(req.query.departmentId);
  if (req.query.status) where.status = String(req.query.status) as Prisma.EnumEmploymentStatusFilter['equals'];
  if (req.user!.role === 'MANAGER') where.id = { in: [...(await teamIds(req.user!.employeeId)), req.user!.employeeId ?? ''] };
  const [items, total] = await Promise.all([
    prisma.employee.findMany({ where, include: listInclude, skip, take, orderBy: { employeeCode: 'asc' } }),
    prisma.employee.count({ where }),
  ]);
  res.json(paged(items.map((e) => hideSalary(e, req.user!.role)), total, page, pageSize));
}));

r.get('/:id', ah(async (req, res) => {
  const u = req.user!;
  const id = req.params.id;
  const allowed = ['ADMIN', 'HR', 'PAYROLL'].includes(u.role) || u.employeeId === id ||
    (u.role === 'MANAGER' && (await teamIds(u.employeeId)).includes(id));
  if (!allowed) throw forbidden('You can only view your own or your team’s profile');
  const emp = await prisma.employee.findUnique({
    where: { id },
    include: {
      ...listInclude,
      shift: true,
      reports: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      onboardingTasks: { orderBy: { sortOrder: 'asc' } },
      user: { select: { email: true, role: true, isActive: true } },
      salaryComponents: { where: { active: true } },
    },
  });
  if (!emp) throw notFound('Employee not found');
  const showSalary = ['ADMIN', 'HR', 'PAYROLL'].includes(u.role) || u.employeeId === id;
  res.json(showSalary ? emp : { ...hideSalary(emp, u.role), salaryComponents: [] });
}));

async function validateRefs(data: { departmentId?: string | null; designationId?: string | null; managerId?: string | null }, selfId?: string) {
  if (data.managerId && data.managerId === selfId) throw badRequest('An employee cannot be their own manager');
  if (data.designationId && data.departmentId) {
    const d = await prisma.designation.findUnique({ where: { id: data.designationId } });
    if (d && d.departmentId !== data.departmentId) throw badRequest('Designation does not belong to the selected department');
  }
}

r.post('/', requireRole('HR'), ah(async (req, res) => {
  const body = createSchema.parse(req.body);
  await validateRefs(body);
  const count = await prisma.employee.count();
  const employeeCode = `PC${String(1001 + count).padStart(4, '0')}`;
  const { createAccount, role, password, ...data } = body;
  if (role !== 'EMPLOYEE' && req.user!.role !== 'ADMIN' && createAccount) throw forbidden('Only administrators can assign elevated roles');

  const emp = await prisma.$transaction(async (tx) => {
    const created = await tx.employee.create({
      data: {
        ...data, employeeCode,
        joiningDate: dateOnly(data.joiningDate),
        dateOfBirth: data.dateOfBirth ? dateOnly(data.dateOfBirth) : null,
        onboardingTasks: data.status === 'ONBOARDING' ? { create: ONBOARDING_TEMPLATE.map((t, i) => ({ ...t, sortOrder: i })) } : undefined,
      },
      include: listInclude,
    });
    if (createAccount) {
      await tx.user.create({ data: { email: created.email, role, employeeId: created.id, passwordHash: await bcrypt.hash(password ?? 'Welcome@123', 10) } });
    }
    return created;
  });
  await audit(req.user!.id, 'EMPLOYEE_CREATED', 'Employee', emp.id, `Created ${emp.firstName} ${emp.lastName} (${emp.employeeCode})`);
  res.status(201).json(emp);
}));

r.put('/:id', requireRole('HR'), ah(async (req, res) => {
  const body = employeeSchema.partial().parse(req.body);
  const existing = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!existing) throw notFound('Employee not found');
  await validateRefs({ departmentId: body.departmentId ?? existing.departmentId, designationId: body.designationId, managerId: body.managerId }, existing.id);
  const updated = await prisma.employee.update({
    where: { id: existing.id },
    data: {
      ...body,
      joiningDate: body.joiningDate ? dateOnly(body.joiningDate) : undefined,
      dateOfBirth: body.dateOfBirth ? dateOnly(body.dateOfBirth) : undefined,
    },
    include: listInclude,
  });
  await audit(req.user!.id, 'EMPLOYEE_UPDATED', 'Employee', existing.id, `Updated ${updated.firstName} ${updated.lastName} (${Object.keys(body).join(', ')})`);
  if (body.basicSalary !== undefined && body.basicSalary !== existing.basicSalary) {
    await audit(req.user!.id, 'SALARY_CHANGED', 'Employee', existing.id,
      `Basic salary for ${existing.employeeCode} changed ${formatPaise(existing.basicSalary)} → ${formatPaise(body.basicSalary)}`);
  }
  if (body.status && body.status !== 'ACTIVE' && body.status !== 'ONBOARDING') {
    await prisma.user.updateMany({ where: { employeeId: existing.id }, data: { isActive: false } });
  }
  res.json(updated);
}));

/** Soft delete: deactivate the employee and their login */
r.delete('/:id', requireRole('HR'), ah(async (req, res) => {
  const emp = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!emp) throw notFound('Employee not found');
  if (emp.id === req.user!.employeeId) throw badRequest('You cannot deactivate yourself');
  await prisma.$transaction([
    prisma.employee.update({ where: { id: emp.id }, data: { status: 'INACTIVE', exitDate: new Date() } }),
    prisma.user.updateMany({ where: { employeeId: emp.id }, data: { isActive: false } }),
  ]);
  await audit(req.user!.id, 'EMPLOYEE_DEACTIVATED', 'Employee', emp.id, `Deactivated ${emp.firstName} ${emp.lastName} (${emp.employeeCode})`);
  res.json({ ok: true });
}));

/* ---- Employee-specific salary components ---- */
const componentSchema = z.object({
  name: z.string().trim().min(1),
  kind: z.enum(['ALLOWANCE', 'BONUS', 'DEDUCTION']),
  calcType: z.enum(['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS']),
  value: z.number().int().min(0),
}).refine((c) => !(c.kind !== 'DEDUCTION' && c.calcType === 'PERCENT_OF_GROSS'), { message: 'Earnings cannot be a percent of gross', path: ['calcType'] });

r.post('/:id/components', requireRole('PAYROLL', 'HR'), ah(async (req, res) => {
  const body = componentSchema.parse(req.body);
  const emp = await prisma.employee.findUnique({ where: { id: req.params.id } });
  if (!emp) throw notFound('Employee not found');
  const c = await prisma.salaryComponent.create({ data: { ...body, employeeId: emp.id } });
  await audit(req.user!.id, 'SALARY_CHANGED', 'SalaryComponent', c.id, `Added ${body.kind.toLowerCase()} "${body.name}" for ${emp.employeeCode}`);
  res.status(201).json(c);
}));

r.delete('/:id/components/:componentId', requireRole('PAYROLL', 'HR'), ah(async (req, res) => {
  const c = await prisma.salaryComponent.findFirst({ where: { id: req.params.componentId, employeeId: req.params.id } });
  if (!c) throw notFound('Component not found');
  await prisma.salaryComponent.update({ where: { id: c.id }, data: { active: false } });
  await audit(req.user!.id, 'SALARY_CHANGED', 'SalaryComponent', c.id, `Removed "${c.name}" from employee ${req.params.id}`);
  res.json({ ok: true });
}));

export default r;
