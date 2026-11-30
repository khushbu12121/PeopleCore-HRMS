/* PeopleCore synthetic seed data — all names, emails and salaries are fictional. */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { addDays, today, isoDate } from '../src/lib/dates';
import { createLeaveRequest, decideLeave } from '../src/services/leaveService';
import { createRun, markPaid, processRun } from '../src/services/payrollService';
import { ONBOARDING_TEMPLATE } from '../src/routes/employees';

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
const rupees = (r: number) => Math.round(r / 100) * 100 * 100; // round to ₹100, return paise

export const DEMO_PASSWORD = 'Password@123';

const FIRST = ['Aditi', 'Kabir', 'Isha', 'Vivaan', 'Ananya', 'Reyansh', 'Diya', 'Ishaan', 'Meera', 'Arnav', 'Saanvi', 'Dhruv', 'Kiara', 'Aryan', 'Myra', 'Vihaan', 'Tara', 'Krish', 'Nisha', 'Yash', 'Pooja', 'Siddharth', 'Riya', 'Karan', 'Sneha', 'Manav', 'Avni', 'Rahul', 'Ira', 'Dev', 'Kavya', 'Aman'];
const LAST = ['Iyer', 'Nair', 'Reddy', 'Malhotra', 'Bose', 'Chopra', 'Desai', 'Joshi', 'Kulkarni', 'Menon', 'Pillai', 'Rao', 'Saxena', 'Sethi', 'Bhatt', 'Agarwal', 'Das', 'Khanna', 'Patel', 'Singh'];

const DEPTS = [
  { name: 'Engineering', code: 'ENG', description: 'Product engineering & platform', roles: ['Software Engineer', 'Senior Software Engineer', 'Tech Lead', 'Engineering Manager'] },
  { name: 'Human Resources', code: 'HR', description: 'People operations & talent', roles: ['HR Executive', 'HR Business Partner', 'HR Manager'] },
  { name: 'Finance', code: 'FIN', description: 'Finance, accounting & payroll', roles: ['Accountant', 'Payroll Specialist', 'Finance Manager'] },
  { name: 'Sales', code: 'SAL', description: 'New business & accounts', roles: ['Sales Associate', 'Account Executive', 'Sales Manager'] },
  { name: 'Marketing', code: 'MKT', description: 'Brand, content & growth', roles: ['Marketing Associate', 'Content Strategist', 'Marketing Manager'] },
  { name: 'Customer Success', code: 'CS', description: 'Support & customer success', roles: ['Support Specialist', 'Customer Success Manager'] },
  { name: 'Operations', code: 'OPS', description: 'IT, facilities & administration', roles: ['Operations Executive', 'IT Administrator', 'Head of Operations'] },
];
const BASE_BY_LEVEL = [0, 38000, 60000, 90000, 130000];

async function wipe() {
  await prisma.$transaction([
    prisma.auditLog.deleteMany(), prisma.payslip.deleteMany(), prisma.payrollEntry.deleteMany(), prisma.payrollRun.deleteMany(),
    prisma.salaryComponent.deleteMany(), prisma.employeeDocument.deleteMany(), prisma.performanceReview.deleteMany(),
    prisma.leaveRequest.deleteMany(), prisma.leaveBalance.deleteMany(), prisma.leaveType.deleteMany(),
    prisma.attendance.deleteMany(), prisma.onboardingTask.deleteMany(), prisma.user.deleteMany(),
    prisma.department.updateMany({ data: { headId: null } }),
  ]);
  await prisma.employee.updateMany({ data: { managerId: null } });
  await prisma.employee.deleteMany();
  await prisma.designation.deleteMany();
  await prisma.department.deleteMany();
  await prisma.shift.deleteMany();
}

async function main() {
  if (process.env.SEED_ONLY_IF_EMPTY === 'true' && (await prisma.user.count()) > 0) {
    console.log('Database already has data — skipping seed (SEED_ONLY_IF_EMPTY=true).');
    return;
  }
  console.log('Seeding PeopleCore (synthetic data)…');
  await wipe();
  const t = today();
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const shifts = {
    general: await prisma.shift.create({ data: { name: 'General', startTime: '09:00', endTime: '18:00', graceMinutes: 15 } }),
    early: await prisma.shift.create({ data: { name: 'Early', startTime: '06:00', endTime: '14:00', graceMinutes: 10 } }),
    night: await prisma.shift.create({ data: { name: 'Night Support', startTime: '22:00', endTime: '06:00', graceMinutes: 15 } }),
  };

  const depts: Record<string, { id: string; desig: { id: string; title: string; level: number }[] }> = {};
  for (const d of DEPTS) {
    const dep = await prisma.department.create({ data: { name: d.name, code: d.code, description: d.description } });
    const desig = [];
    for (let i = 0; i < d.roles.length; i++) desig.push(await prisma.designation.create({ data: { title: d.roles[i], level: i + 1, departmentId: dep.id } }));
    depts[d.code] = { id: dep.id, desig };
  }

  let code = 1001;
  const mk = async (o: { first: string; last: string; dept: string; level: number; managerId?: string; joined: Date; email?: string; status?: 'ACTIVE' | 'ONBOARDING' | 'INACTIVE'; shiftId?: string }) => {
    const dep = depts[o.dept];
    const desig = dep.desig[Math.min(o.level, dep.desig.length) - 1];
    const base = BASE_BY_LEVEL[Math.min(desig.level, 4)] * (0.9 + rand() * 0.3);
    const email = o.email ?? `${o.first}.${o.last}${code}`.toLowerCase() + '@peoplecore.dev';
    return prisma.employee.create({
      data: {
        employeeCode: `PC${code++}`, firstName: o.first, lastName: o.last, email,
        phone: `+91 9${Math.floor(100000000 + rand() * 899999999)}`,
        dateOfBirth: new Date(Date.UTC(1975 + Math.floor(rand() * 26), Math.floor(rand() * 12), 1 + Math.floor(rand() * 28))),
        joiningDate: o.joined, status: o.status ?? 'ACTIVE', basicSalary: rupees(base),
        departmentId: dep.id, designationId: desig.id, managerId: o.managerId, shiftId: o.shiftId ?? shifts.general.id,
      },
    });
  };
  const yearsAgo = (y: number) => addDays(t, -Math.floor(y * 365 + rand() * 120));

  // Demo role holders
  const admin = await mk({ first: 'Aarav', last: 'Mehta', dept: 'OPS', level: 3, joined: yearsAgo(6), email: 'admin@peoplecore.dev' });
  const hr = await mk({ first: 'Priya', last: 'Sharma', dept: 'HR', level: 3, managerId: admin.id, joined: yearsAgo(4), email: 'hr@peoplecore.dev' });
  const payroll = await mk({ first: 'Rohan', last: 'Gupta', dept: 'FIN', level: 2, managerId: admin.id, joined: yearsAgo(3), email: 'payroll@peoplecore.dev' });
  const manager = await mk({ first: 'Neha', last: 'Kapoor', dept: 'ENG', level: 4, managerId: admin.id, joined: yearsAgo(5), email: 'manager@peoplecore.dev' });
  const employee = await mk({ first: 'Arjun', last: 'Verma', dept: 'ENG', level: 1, managerId: manager.id, joined: addDays(t, -400), email: 'employee@peoplecore.dev' });

  await prisma.user.createMany({
    data: [
      { email: 'admin@peoplecore.dev', role: 'ADMIN', employeeId: admin.id, passwordHash: hash },
      { email: 'hr@peoplecore.dev', role: 'HR', employeeId: hr.id, passwordHash: hash },
      { email: 'payroll@peoplecore.dev', role: 'PAYROLL', employeeId: payroll.id, passwordHash: hash },
      { email: 'manager@peoplecore.dev', role: 'MANAGER', employeeId: manager.id, passwordHash: hash },
      { email: 'employee@peoplecore.dev', role: 'EMPLOYEE', employeeId: employee.id, passwordHash: hash },
    ],
  });

  // Department heads (managers) and staff
  const heads: Record<string, string> = { ENG: manager.id, HR: hr.id, OPS: admin.id };
  for (const d of ['FIN', 'SAL', 'MKT', 'CS']) {
    const h = await mk({ first: pick(FIRST), last: pick(LAST), dept: d, level: 4, managerId: admin.id, joined: yearsAgo(3 + rand() * 3) });
    heads[d] = h.id;
    await prisma.user.create({ data: { email: h.email, role: 'MANAGER', employeeId: h.id, passwordHash: hash } });
  }
  for (const [c, id] of Object.entries(heads)) await prisma.department.update({ where: { id: depts[c].id }, data: { headId: id } });
  await prisma.employee.update({ where: { id: payroll.id }, data: { managerId: heads.FIN } });

  const staffPlan: [string, number][] = [['ENG', 7], ['HR', 2], ['FIN', 2], ['SAL', 5], ['MKT', 3], ['CS', 4], ['OPS', 2]];
  const all = [admin, hr, payroll, manager, employee];
  for (const [d, n] of staffPlan) {
    for (let i = 0; i < n; i++) {
      const e = await mk({
        first: pick(FIRST), last: pick(LAST), dept: d, level: 1 + Math.floor(rand() * 3), managerId: heads[d],
        joined: rand() < 0.15 ? addDays(t, -Math.floor(rand() * 25 + 2)) : yearsAgo(0.3 + rand() * 5),
        shiftId: d === 'CS' && i < 2 ? shifts.night.id : d === 'OPS' ? shifts.early.id : undefined,
      });
      all.push(e);
    }
  }
  // Former employees (attrition data)
  for (let i = 0; i < 4; i++) {
    const e = await mk({ first: pick(FIRST), last: pick(LAST), dept: pick(['SAL', 'ENG', 'CS', 'MKT']), level: 1, joined: yearsAgo(2), status: 'INACTIVE' });
    await prisma.employee.update({ where: { id: e.id }, data: { exitDate: addDays(t, -Math.floor(rand() * 300 + 20)) } });
  }
  // New hires in onboarding
  const newHires = [];
  for (const [d, first, last] of [['ENG', 'Zoya', 'Fernandes'], ['SAL', 'Kunal', 'Mishra'], ['MKT', 'Sana', 'Qureshi']] as const) {
    const e = await mk({ first, last, dept: d, level: 1, managerId: heads[d], joined: addDays(t, -Math.floor(rand() * 10)), status: 'ONBOARDING' });
    const done = Math.floor(rand() * 4);
    await prisma.onboardingTask.createMany({ data: ONBOARDING_TEMPLATE.map((tk, i) => ({ ...tk, sortOrder: i, employeeId: e.id, completed: i < done, completedAt: i < done ? new Date() : null })) });
    newHires.push(e);
    all.push(e);
  }

  // Leave types
  const lt = {
    annual: await prisma.leaveType.create({ data: { code: 'ANNUAL', name: 'Annual Leave', annualQuota: 18 } }),
    sick: await prisma.leaveType.create({ data: { code: 'SICK', name: 'Sick Leave', annualQuota: 10 } }),
    casual: await prisma.leaveType.create({ data: { code: 'CASUAL', name: 'Casual Leave', annualQuota: 8 } }),
    unpaid: await prisma.leaveType.create({ data: { code: 'UNPAID', name: 'Unpaid Leave', annualQuota: 0, paid: false } }),
  };

  // Leave history via the real service (validations + balance updates)
  const hrUser = await prisma.user.findUniqueOrThrow({ where: { email: 'hr@peoplecore.dev' } });
  const hrActor = { id: hrUser.id, email: hrUser.email, role: hrUser.role, employeeId: hrUser.employeeId };
  const nextWeekday = (d: Date) => { let x = d; while ([0, 6].includes(x.getUTCDay())) x = addDays(x, 1); return x; };
  const leaveDays = new Set<string>();
  const veterans = all.filter((e) => e.status === 'ACTIVE' && e.joiningDate < addDays(t, -90));
  for (const e of veterans) {
    if (rand() < 0.55) {
      const start = nextWeekday(addDays(t, -Math.floor(rand() * 50 + 5)));
      const type = pick([lt.annual, lt.sick, lt.casual, lt.annual]);
      const end = nextWeekday(addDays(start, Math.floor(rand() * 2)));
      if (start.getUTCFullYear() !== end.getUTCFullYear()) continue;
      try {
        const req = await createLeaveRequest(e.id, { leaveTypeId: type.id, startDate: isoDate(start), endDate: isoDate(end), reason: pick(['Family function', 'Feeling unwell', 'Personal errand', 'Short vacation']) }, hrUser.id);
        const approve = rand() < 0.85 && e.id !== hr.id;
        await decideLeave(req.id, hrActor, approve, approve ? 'Approved' : 'Team coverage is short that week');
        if (approve) for (let d = start; d <= end; d = addDays(d, 1)) leaveDays.add(`${e.id}|${isoDate(d)}`);
      } catch { /* skip collisions */ }
    }
  }
  // Pending requests: employee (for manager approval demo) + a few others
  await createLeaveRequest(employee.id, { leaveTypeId: lt.annual.id, startDate: isoDate(nextWeekday(addDays(t, 10))), endDate: isoDate(nextWeekday(addDays(t, 12))), reason: 'Visiting family for a wedding' }, undefined);
  const engReports = all.filter((e) => e.managerId === manager.id && e.id !== employee.id);
  for (const e of engReports.slice(0, 2)) {
    await createLeaveRequest(e.id, { leaveTypeId: pick([lt.casual.id, lt.sick.id]), startDate: isoDate(nextWeekday(addDays(t, 5 + Math.floor(rand() * 10)))), endDate: isoDate(nextWeekday(addDays(t, 16))), reason: 'Personal work' }).catch(() => undefined);
  }
  for (const e of veterans.filter((x) => x.managerId && x.managerId !== manager.id).slice(3, 6)) {
    await createLeaveRequest(e.id, { leaveTypeId: lt.casual.id, startDate: isoDate(nextWeekday(addDays(t, 20))), endDate: isoDate(nextWeekday(addDays(t, 20))), reason: 'Personal appointment' }).catch(() => undefined);
  }
  // One approved unpaid leave last month (shows unpaid deduction in payroll)
  const lastMonthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 10));
  const unpaidReq = await createLeaveRequest(employee.id, { leaveTypeId: lt.unpaid.id, startDate: isoDate(nextWeekday(lastMonthStart)), endDate: isoDate(nextWeekday(lastMonthStart)), reason: 'Extended personal travel' }, undefined).catch(() => null);
  if (unpaidReq) {
    const mUser = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@peoplecore.dev' } });
    await decideLeave(unpaidReq.id, { id: mUser.id, email: mUser.email, role: mUser.role, employeeId: mUser.employeeId }, true, 'OK');
    leaveDays.add(`${employee.id}|${isoDate(unpaidReq.startDate)}`);
  }

  // Attendance: ~75 days of history for active staff (overtime, late, half-day, rare absence)
  const shiftsById = Object.fromEntries(Object.values(shifts).map((s) => [s.id, s]));
  const rows = [];
  const activeStaff = all.filter((e) => e.status !== 'INACTIVE');
  for (let back = 75; back >= 1; back--) {
    const day = addDays(t, -back);
    if ([0, 6].includes(day.getUTCDay())) continue;
    for (const e of activeStaff) {
      if (day < e.joiningDate || leaveDays.has(`${e.id}|${isoDate(day)}`)) continue;
      const s = shiftsById[e.shiftId!];
      const [sh, sm] = s.startTime.split(':').map(Number);
      const r = rand();
      const status = r < 0.03 ? 'ABSENT' : r < 0.11 ? 'LATE' : r < 0.14 ? 'HALF_DAY' : 'PRESENT';
      if (status === 'ABSENT') { rows.push({ employeeId: e.id, date: day, status, workMinutes: 0, overtimeMinutes: 0 }); continue; }
      const lateBy = status === 'LATE' ? 20 + Math.floor(rand() * 40) : Math.floor(rand() * 12) - 8;
      const checkIn = new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), sh, sm + lateBy);
      const shiftMin = 8 * 60 + (s.name === 'General' ? 60 : 0);
      const work = status === 'HALF_DAY' ? 200 + Math.floor(rand() * 60) : shiftMin - 15 + Math.floor(rand() * 40) + (rand() < 0.12 ? 60 + Math.floor(rand() * 120) : 0);
      rows.push({
        employeeId: e.id, date: day, status, checkIn, checkOut: new Date(checkIn.getTime() + work * 60000),
        workMinutes: work, overtimeMinutes: Math.max(0, work - shiftMin),
      });
    }
  }
  await prisma.attendance.createMany({ data: rows as never });
  // Today: most people checked in already (except the demo employee, so they can try check-in)
  for (const e of activeStaff.filter((x) => x.id !== employee.id && x.shiftId === shifts.general.id)) {
    if (rand() < 0.15 || [0, 6].includes(t.getUTCDay())) continue;
    const late = rand() < 0.12;
    await prisma.attendance.create({ data: { employeeId: e.id, date: t, status: late ? 'LATE' : 'PRESENT', checkIn: new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 9, late ? 30 : Math.floor(rand() * 14)) } });
  }

  // Salary components (global configuration)
  await prisma.salaryComponent.createMany({
    data: [
      { name: 'House Rent Allowance', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_BASIC', value: 4000 },
      { name: 'Special Allowance', kind: 'ALLOWANCE', calcType: 'PERCENT_OF_BASIC', value: 1000 },
      { name: 'Conveyance Allowance', kind: 'ALLOWANCE', calcType: 'FIXED', value: 160000 },
      { name: 'Provident Fund (12%)', kind: 'DEDUCTION', calcType: 'PERCENT_OF_BASIC', value: 1200 },
      { name: 'Professional Tax', kind: 'DEDUCTION', calcType: 'FIXED', value: 20000 },
      { name: 'Income Tax (TDS, flat demo rate)', kind: 'DEDUCTION', calcType: 'PERCENT_OF_GROSS', value: 500 },
    ],
  });
  for (const e of [employee, ...engReports.slice(0, 2), manager]) {
    await prisma.salaryComponent.create({ data: { name: 'Performance Bonus', kind: 'BONUS', calcType: 'FIXED', value: rupees(3000 + rand() * 7000), employeeId: e.id } });
  }
  await prisma.salaryComponent.create({ data: { name: 'Laptop Loan EMI', kind: 'DEDUCTION', calcType: 'FIXED', value: 250000, employeeId: employee.id } });

  // Payroll: two months ago (PAID), last month (PROCESSED). Current month left for the demo.
  const payUser = await prisma.user.findUniqueOrThrow({ where: { email: 'payroll@peoplecore.dev' } });
  for (const back of [2, 1]) {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - back, 1));
    const { run } = await createRun(d.getUTCFullYear(), d.getUTCMonth() + 1, payUser.id);
    await processRun(run.id, payUser.id);
    if (back === 2) await markPaid(run.id, payUser.id);
  }

  // Performance reviews
  const reviewPairs = all.filter((e) => e.managerId && e.status === 'ACTIVE').slice(0, 14);
  for (const e of reviewPairs) {
    await prisma.performanceReview.create({
      data: {
        employeeId: e.id, reviewerId: e.managerId!, period: '2026-H1', rating: 2 + Math.floor(rand() * 4),
        strengths: pick(['Strong ownership and delivery', 'Excellent collaboration across teams', 'Consistently high-quality work', 'Great customer empathy']),
        improvements: pick(['Improve estimation accuracy', 'Delegate more effectively', 'Document decisions more consistently', 'Speak up more in planning']),
        comments: 'Synthetic review for demo purposes.',
        status: rand() < 0.5 ? 'ACKNOWLEDGED' : 'SUBMITTED',
      },
    });
  }

  // Documents (metadata-only simulated file references)
  for (const e of all.slice(0, 18)) {
    await prisma.employeeDocument.create({ data: { employeeId: e.id, title: 'Employment Contract', type: 'CONTRACT', fileName: `contract_${e.employeeCode}.pdf`, status: 'VERIFIED', uploadedAt: e.joiningDate } });
    if (rand() < 0.6) await prisma.employeeDocument.create({ data: { employeeId: e.id, title: 'Government ID (synthetic)', type: 'ID_PROOF', fileName: `id_${e.employeeCode}.pdf`, status: pick(['VERIFIED', 'PENDING']) } });
  }
  for (const e of newHires) await prisma.employeeDocument.create({ data: { employeeId: e.id, title: 'Offer Letter', type: 'OFFER_LETTER', fileName: `offer_${e.employeeCode}.pdf`, status: 'PENDING' } });

  const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@peoplecore.dev' } });
  await prisma.auditLog.create({ data: { userId: adminUser.id, action: 'SYSTEM_SEEDED', entity: 'System', description: 'Database seeded with synthetic demo data' } });

  console.log(`Seeded ${await prisma.employee.count()} employees, ${rows.length} attendance rows, ${await prisma.leaveRequest.count()} leave requests.`);
  console.log(`Demo password for all accounts: ${DEMO_PASSWORD}`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
