import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { ah } from '../lib/errors';
import { addDays, isoDate, today } from '../lib/dates';
import { getBalances } from '../services/leaveService';

const r = Router();

function upcoming(dates: { id: string; firstName: string; lastName: string; date: Date | null; kind: 'BIRTHDAY' | 'ANNIVERSARY' }[], within = 30) {
  const t = today();
  return dates.flatMap((d) => {
    if (!d.date) return [];
    let next = new Date(Date.UTC(t.getUTCFullYear(), d.date.getUTCMonth(), d.date.getUTCDate()));
    if (next < t) next = new Date(Date.UTC(t.getUTCFullYear() + 1, d.date.getUTCMonth(), d.date.getUTCDate()));
    const inDays = Math.round((next.getTime() - t.getTime()) / 86400000);
    const years = next.getUTCFullYear() - d.date.getUTCFullYear();
    if (inDays > within || (d.kind === 'ANNIVERSARY' && years < 1)) return [];
    return [{ employeeId: d.id, name: `${d.firstName} ${d.lastName}`, kind: d.kind, date: isoDate(next), inDays, years }];
  }).sort((a, b) => a.inDays - b.inDays).slice(0, 8);
}

/** Personal dashboard for employees */
r.get('/me', ah(async (req, res) => {
  const id = req.user!.employeeId;
  if (!id) return res.json(null);
  const t = today();
  const monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
  const [att, todayRec, lastSlip, pending] = await Promise.all([
    prisma.attendance.groupBy({ by: ['status'], where: { employeeId: id, date: { gte: monthStart } }, _count: { _all: true } }),
    prisma.attendance.findUnique({ where: { employeeId_date: { employeeId: id, date: t } } }),
    prisma.payslip.findFirst({ where: { entry: { employeeId: id } }, orderBy: { issuedAt: 'desc' }, include: { entry: { include: { run: true } } } }),
    prisma.leaveRequest.count({ where: { employeeId: id, status: 'PENDING' } }),
  ]);
  res.json({
    attendanceThisMonth: Object.fromEntries(att.map((a) => [a.status, a._count._all])),
    today: todayRec,
    balances: await getBalances(id, t.getUTCFullYear()),
    pendingLeaves: pending,
    lastPayslip: lastSlip ? { id: lastSlip.id, number: lastSlip.number, net: lastSlip.entry.net, period: `${lastSlip.entry.run.periodYear}-${String(lastSlip.entry.run.periodMonth).padStart(2, '0')}` } : null,
  });
}));

/** Organisation dashboard */
r.get('/summary', ah(async (req, res) => {
  const t = today();
  const role = req.user!.role;
  const thirtyAgo = addDays(t, -30);
  const fourteenAgo = addDays(t, -13);
  const active = { status: { in: ['ACTIVE', 'ONBOARDING'] as ('ACTIVE' | 'ONBOARDING')[] } };

  const [total, activeCount, newHires, onLeave, pendingLeaves, todayAtt, trendRaw, depts, recent, people, latestRun, onboarding] = await Promise.all([
    prisma.employee.count(),
    prisma.employee.count({ where: active }),
    prisma.employee.count({ where: { joiningDate: { gte: thirtyAgo } } }),
    prisma.leaveRequest.count({ where: { status: 'APPROVED', startDate: { lte: t }, endDate: { gte: t } } }),
    prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
    prisma.attendance.groupBy({ by: ['status'], where: { date: t }, _count: { _all: true } }),
    prisma.attendance.groupBy({ by: ['date', 'status'], where: { date: { gte: fourteenAgo, lte: t } }, _count: { _all: true } }),
    prisma.department.findMany({ select: { name: true, _count: { select: { employees: { where: active } } } }, orderBy: { name: 'asc' } }),
    ['ADMIN', 'HR'].includes(role)
      ? prisma.auditLog.findMany({ take: 8, orderBy: { createdAt: 'desc' }, include: { user: { select: { email: true } } } })
      : Promise.resolve([]),
    prisma.employee.findMany({ where: active, select: { id: true, firstName: true, lastName: true, dateOfBirth: true, joiningDate: true } }),
    prisma.payrollRun.findFirst({ where: { status: { not: 'DRAFT' } }, orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }] }),
    prisma.employee.count({ where: { status: 'ONBOARDING' } }),
  ]);

  const presentToday = todayAtt.filter((a) => a.status !== 'ABSENT').reduce((s, a) => s + a._count._all, 0);
  const markedToday = todayAtt.reduce((s, a) => s + a._count._all, 0);
  const trend: Record<string, { date: string; present: number; late: number; absent: number; halfDay: number }> = {};
  for (const row of trendRaw) {
    const d = isoDate(row.date);
    trend[d] ??= { date: d, present: 0, late: 0, absent: 0, halfDay: 0 };
    const key = row.status === 'PRESENT' ? 'present' : row.status === 'LATE' ? 'late' : row.status === 'ABSENT' ? 'absent' : 'halfDay';
    trend[d][key] += row._count._all;
  }
  const trendList = Object.values(trend).sort((a, b) => a.date.localeCompare(b.date));
  const totalMarked = trendList.reduce((s, d) => s + d.present + d.late + d.absent + d.halfDay, 0);
  const totalPresent = trendList.reduce((s, d) => s + d.present + d.late + d.halfDay * 0.5, 0);

  const canSeePayroll = ['ADMIN', 'PAYROLL', 'HR'].includes(role);
  res.json({
    totals: {
      totalEmployees: total, activeEmployees: activeCount, newHires, onLeaveToday: onLeave, pendingLeaves, onboarding,
      presentToday, markedToday,
      attendanceRate: totalMarked ? Math.round((totalPresent / totalMarked) * 1000) / 10 : 0,
    },
    attendanceTrend: trendList,
    departments: depts.map((d) => ({ name: d.name, count: d._count.employees })),
    recentActivity: recent,
    upcoming: upcoming([
      ...people.map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, date: p.dateOfBirth, kind: 'BIRTHDAY' as const })),
      ...people.map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, date: p.joiningDate, kind: 'ANNIVERSARY' as const })),
    ]),
    payroll: canSeePayroll && latestRun ? {
      period: `${latestRun.periodYear}-${String(latestRun.periodMonth).padStart(2, '0')}`, status: latestRun.status,
      totalGross: latestRun.totalGross, totalDeductions: latestRun.totalDeductions, totalNet: latestRun.totalNet, employeeCount: latestRun.employeeCount,
    } : null,
  });
}));

export default r;
