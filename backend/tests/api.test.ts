import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, as, PASSWORD } from './helpers';
import { prisma } from '../src/lib/prisma';

afterAll(() => prisma.$disconnect());

describe('Authentication', () => {
  it('logs in with valid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'admin@peoplecore.dev', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user.role).toBe('ADMIN');
  });
  it('rejects invalid credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'admin@peoplecore.dev', password: 'wrong-password' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid/i);
  });
  it('rejects requests without a token and with a forged token', async () => {
    expect((await request(app).get('/api/employees')).status).toBe(401);
    expect((await request(app).get('/api/employees').set('Authorization', 'Bearer abc.def.ghi')).status).toBe(401);
  });
});

describe('Authorization (RBAC enforced on the API)', () => {
  it('blocks employees from payroll, audit logs and employee admin', async () => {
    const h = await as('employee');
    expect((await request(app).get('/api/payroll/runs').set(h)).status).toBe(403);
    expect((await request(app).get('/api/admin/audit-logs').set(h)).status).toBe(403);
    expect((await request(app).post('/api/employees').set(h).send({})).status).toBe(403);
  });
  it('blocks HR from payroll processing and managers from audit logs', async () => {
    expect((await request(app).post('/api/payroll/runs').set(await as('hr')).send({ year: 2030, month: 1 })).status).toBe(403);
    expect((await request(app).get('/api/admin/audit-logs').set(await as('manager'))).status).toBe(403);
  });
  it('prevents employees viewing other employeesâ€™ payslips/profiles', async () => {
    const other = await prisma.employee.findFirstOrThrow({ where: { email: 'hr@peoplecore.dev' } });
    expect((await request(app).get(`/api/employees/${other.id}`).set(await as('employee'))).status).toBe(403);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { entry: { employeeId: other.id } } });
    expect((await request(app).get(`/api/payslips/${slip.id}`).set(await as('employee'))).status).toBe(403);
  });
  it('lets admin access everything', async () => {
    expect((await request(app).get('/api/admin/audit-logs').set(await as('admin'))).status).toBe(200);
    expect((await request(app).get('/api/payroll/runs').set(await as('admin'))).status).toBe(200);
  });
});

describe('Employees API', () => {
  const base = { firstName: 'Test', lastName: 'Hire', joiningDate: '2026-11-02', basicSalary: 4500000, status: 'ONBOARDING' };
  it('creates an employee with onboarding checklist and audit log', async () => {
    const res = await request(app).post('/api/employees').set(await as('hr')).send({ ...base, email: 'test.hire@peoplecore.dev' });
    expect(res.status).toBe(201);
    expect(res.body.employeeCode).toMatch(/^PC\d+/);
    const tasks = await prisma.onboardingTask.count({ where: { employeeId: res.body.id } });
    expect(tasks).toBe(5);
    const log = await prisma.auditLog.findFirst({ where: { action: 'EMPLOYEE_CREATED', entityId: res.body.id } });
    expect(log).not.toBeNull();
  });
  it('returns field-level validation errors', async () => {
    const res = await request(app).post('/api/employees').set(await as('hr')).send({ firstName: '', email: 'not-an-email', basicSalary: -1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['firstName', 'email', 'basicSalary', 'joiningDate']));
  });
  it('rejects duplicate emails with 409', async () => {
    const res = await request(app).post('/api/employees').set(await as('hr')).send({ ...base, email: 'admin@peoplecore.dev' });
    expect(res.status).toBe(409);
  });
  it('audits salary changes', async () => {
    const emp = await prisma.employee.findFirstOrThrow({ where: { email: 'test.hire@peoplecore.dev' } });
    const res = await request(app).put(`/api/employees/${emp.id}`).set(await as('hr')).send({ basicSalary: 5000000 });
    expect(res.status).toBe(200);
    expect(await prisma.auditLog.count({ where: { action: 'SALARY_CHANGED', entityId: emp.id } })).toBe(1);
  });
  it('handles unknown endpoints, malformed JSON and missing records', async () => {
    const h = await as('hr');
    expect((await request(app).get('/api/nope').set(h)).status).toBe(404);
    expect((await request(app).get('/api/employees/does-not-exist').set(h)).status).toBe(404);
    const bad = await request(app).post('/api/employees').set(h).set('Content-Type', 'application/json').send('{"broken":');
    expect(bad.status).toBe(400);
  });
});

describe('Leave management', () => {
  let employeeId: string;
  let annualId: string;
  let sickId: string;
  beforeAll(async () => {
    const res = await request(app).post('/api/employees').set(await as('hr')).send({
      firstName: 'Leave', lastName: 'Tester', email: 'leave.tester@peoplecore.dev', joiningDate: '2025-01-06', basicSalary: 4000000,
      managerId: (await prisma.employee.findFirstOrThrow({ where: { email: 'manager@peoplecore.dev' } })).id,
    });
    employeeId = res.body.id;
    annualId = (await prisma.leaveType.findUniqueOrThrow({ where: { code: 'ANNUAL' } })).id;
    sickId = (await prisma.leaveType.findUniqueOrThrow({ where: { code: 'SICK' } })).id;
  });
  const file = async (body: object) => request(app).post('/api/leaves/requests').set(await as('hr')).send({ employeeId, reason: 'Testing leave', ...body });

  it('accepts a valid request and counts only working days', async () => {
    const res = await file({ leaveTypeId: annualId, startDate: '2026-12-04', endDate: '2026-12-08' }); // Fri..Tue
    expect(res.status).toBe(201);
    expect(res.body.days).toBe(3);
    expect(res.body.status).toBe('PENDING');
  });
  it('rejects an invalid date range', async () => {
    const res = await file({ leaveTypeId: annualId, startDate: '2026-12-10', endDate: '2026-12-09' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/end date/i);
  });
  it('rejects overlapping requests', async () => {
    const res = await file({ leaveTypeId: sickId, startDate: '2026-12-08', endDate: '2026-12-09' });
    expect(res.status).toBe(409);
  });
  it('rejects requests exceeding the balance', async () => {
    const res = await file({ leaveTypeId: sickId, startDate: '2026-12-14', endDate: '2026-12-31' }); // 14 days > 10
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/insufficient/i);
  });
  it('approval updates the balance; decisions are final', async () => {
    const pending = await prisma.leaveRequest.findFirstOrThrow({ where: { employeeId, status: 'PENDING' } });
    const before = await prisma.leaveBalance.findFirstOrThrow({ where: { employeeId, leaveTypeId: annualId, year: 2026 } });
    const res = await request(app).post(`/api/leaves/requests/${pending.id}/approve`).set(await as('manager')).send({ note: 'Enjoy' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('APPROVED');
    const after = await prisma.leaveBalance.findFirstOrThrow({ where: { id: before.id } });
    expect(after.used - before.used).toBe(3);
    expect((await request(app).post(`/api/leaves/requests/${pending.id}/reject`).set(await as('hr'))).status).toBe(409);
  });
  it('rejection leaves the balance untouched', async () => {
    const created = await file({ leaveTypeId: sickId, startDate: '2026-12-21', endDate: '2026-12-21' });
    const res = await request(app).post(`/api/leaves/requests/${created.body.id}/reject`).set(await as('hr')).send({ note: 'Busy period' });
    expect(res.body.status).toBe('REJECTED');
    const bal = await prisma.leaveBalance.findFirstOrThrow({ where: { employeeId, leaveTypeId: sickId, year: 2026 } });
    expect(bal.used).toBe(0);
  });
  it('managers cannot approve requests outside their team, nor their own', async () => {
    const hrEmp = await prisma.employee.findFirstOrThrow({ where: { email: 'hr@peoplecore.dev' } });
    const r1 = await request(app).post('/api/leaves/requests').set(await as('hr')).send({ leaveTypeId: annualId, startDate: '2026-12-28', endDate: '2026-12-28', reason: 'HR own leave' });
    expect(r1.status).toBe(201);
    expect(r1.body.employeeId).toBe(hrEmp.id);
    expect((await request(app).post(`/api/leaves/requests/${r1.body.id}/approve`).set(await as('manager'))).status).toBe(403);
    expect((await request(app).post(`/api/leaves/requests/${r1.body.id}/approve`).set(await as('hr'))).status).toBe(403);
  });
});

describe('Payroll', () => {
  it('creating a run for the same period is idempotent', async () => {
    const h = await as('payroll');

    const a = await request(app).post('/api/payroll/runs').set(h).send({ year: 2035, month: 1 });
    const b = await request(app).post('/api/payroll/runs').set(h).send({ year: 2035, month: 1 });

    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect(b.body.created).toBe(false);
  });

  it('processing twice never duplicates entries', async () => {
    const h = await as('payroll');

    const created = await request(app).post('/api/payroll/runs').set(h).send({ year: 2035, month: 2 });
    expect(created.status).toBe(201);

    const run = await prisma.payrollRun.findUniqueOrThrow({
      where: { periodYear_periodMonth: { periodYear: 2035, periodMonth: 2 } },
    });

    const [first, second] = await Promise.all([
      request(app).post(`/api/payroll/runs/${run.id}/process`).set(h),
      request(app).post(`/api/payroll/runs/${run.id}/process`).set(h),
    ]);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect([first.body.alreadyProcessed, second.body.alreadyProcessed].sort()).toEqual([false, true]);

    const third = await request(app).post(`/api/payroll/runs/${run.id}/process`).set(h);
    expect(third.body.alreadyProcessed).toBe(true);

    const entries = await prisma.payrollEntry.count({ where: { runId: run.id } });
    const distinct = await prisma.payrollEntry.groupBy({ by: ['employeeId'], where: { runId: run.id } });

    expect(entries).toBeGreaterThan(0);
    expect(entries).toBe(distinct.length);
    expect(await prisma.payslip.count({ where: { entry: { runId: run.id } } })).toBe(entries);

    const full = await prisma.payrollRun.findUniqueOrThrow({ where: { id: run.id }, include: { entries: true } });
    expect(full.totalNet).toBe(full.entries.reduce((s, e) => s + e.net, 0));

    for (const e of full.entries) {
      expect(e.net).toBe(Math.max(0, e.gross - e.deductions));
    }
  });

  it('database constraint blocks a duplicate entry even if application logic is bypassed', async () => {
    const entry = await prisma.payrollEntry.findFirstOrThrow({
      where: { run: { periodYear: 2035, periodMonth: 2 } },
    });

    const { id: _id, createdAt: _c, breakdown, ...rest } = entry;

    await expect(
      prisma.payrollEntry.create({ data: { ...rest, breakdown: breakdown as object } }),
    ).rejects.toThrow();
  });

  it('processed runs cannot be deleted; DRAFT required to delete', async () => {
    const run = await prisma.payrollRun.findUniqueOrThrow({
      where: { periodYear_periodMonth: { periodYear: 2035, periodMonth: 2 } },
    });

    expect((await request(app).delete(`/api/payroll/runs/${run.id}`).set(await as('payroll'))).status).toBe(409);
  });

  it('employees can see their own payslips only', async () => {
    const res = await request(app).get('/api/payslips').set(await as('employee'));
    expect(res.status).toBe(200);

    const me = await prisma.employee.findFirstOrThrow({ where: { email: 'employee@peoplecore.dev' } });
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.every((p: { entry: { employeeId: string } }) => p.entry.employeeId === me.id)).toBe(true);
  });
});
describe('Attendance rules', () => {
  it('prevents checking out without checking in', async () => {
    const h = await as('employee');
    const me = await prisma.employee.findFirstOrThrow({ where: { email: 'employee@peoplecore.dev' } });
    await prisma.attendance.deleteMany({ where: { employeeId: me.id, checkOut: null } });
    const res = await request(app).post('/api/attendance/check-out').set(h);
    expect(res.status).toBe(400);
    expect((await request(app).post('/api/attendance/check-in').set(h)).status).toBe(201);
    expect((await request(app).post('/api/attendance/check-in').set(h)).status).toBe(409);
    const out = await request(app).post('/api/attendance/check-out').set(h);
    expect(out.status).toBe(200);
    expect(out.body.status).toBe('HALF_DAY'); // worked ~0 minutes
  });
});

