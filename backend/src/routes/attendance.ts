import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { ah, badRequest } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { pageParams, paged } from '../lib/paginate';
import { assertCanView, requireEmployee, visibleEmployeeIds } from '../lib/scope';
import { dateOnly, monthRange, today } from '../lib/dates';
import { checkIn, checkOut } from '../services/attendanceService';
import { audit } from '../lib/audit';

const r = Router();

r.post('/check-in', ah(async (req, res) => res.status(201).json(await checkIn(requireEmployee(req)))));
r.post('/check-out', ah(async (req, res) => res.json(await checkOut(requireEmployee(req)))));

r.get('/today', ah(async (req, res) => {
  const employeeId = requireEmployee(req);
  const rec = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date: today() } } });
  res.json(rec);
}));

r.get('/', ah(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req, 15);
  const ids = await visibleEmployeeIds(req);
  const where: Prisma.AttendanceWhereInput = {};
  const empWhere: Prisma.EmployeeWhereInput = {};
  if (ids) where.employeeId = { in: ids };
  if (req.query.employeeId) { await assertCanView(req, String(req.query.employeeId)); where.employeeId = String(req.query.employeeId); }
  if (req.query.status) where.status = String(req.query.status) as Prisma.EnumAttendanceStatusFilter['equals'];
  try {
    if (req.query.from || req.query.to) where.date = {
      ...(req.query.from ? { gte: dateOnly(String(req.query.from)) } : {}),
      ...(req.query.to ? { lte: dateOnly(String(req.query.to)) } : {}),
    };
  } catch { throw badRequest('Dates must be YYYY-MM-DD'); }
  const q = String(req.query.q ?? '').trim();
  if (q) { empWhere.OR = [{ firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } }, { employeeCode: { contains: q, mode: 'insensitive' } }]; where.employee = empWhere; }
  const [items, total] = await Promise.all([
    prisma.attendance.findMany({
      where, skip, take, orderBy: [{ date: 'desc' }, { employee: { employeeCode: 'asc' } }],
      include: { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } } },
    }),
    prisma.attendance.count({ where }),
  ]);
  res.json(paged(items, total, page, pageSize));
}));

/** Monthly summary per employee: ?month=YYYY-MM */
r.get('/summary', ah(async (req, res) => {
  const m = String(req.query.month ?? new Date().toISOString().slice(0, 7));
  if (!/^\d{4}-\d{2}$/.test(m)) throw badRequest('month must be YYYY-MM');
  const [y, mo] = m.split('-').map(Number);
  const { start, end } = monthRange(y, mo);
  const ids = await visibleEmployeeIds(req);
  const grouped = await prisma.attendance.groupBy({
    by: ['employeeId', 'status'],
    where: { date: { gte: start, lte: end }, ...(ids ? { employeeId: { in: ids } } : {}) },
    _count: { _all: true }, _sum: { workMinutes: true, overtimeMinutes: true },
  });
  const emps = await prisma.employee.findMany({
    where: { id: { in: [...new Set(grouped.map((g) => g.employeeId))] } },
    select: { id: true, employeeCode: true, firstName: true, lastName: true },
  });
  const rows = emps.map((e) => {
    const g = grouped.filter((x) => x.employeeId === e.id);
    const c = (s: string) => g.find((x) => x.status === s)?._count._all ?? 0;
    const present = c('PRESENT'), late = c('LATE'), half = c('HALF_DAY'), absent = c('ABSENT');
    const total = present + late + half + absent;
    return {
      ...e, present, late, halfDay: half, absent,
      workHours: Math.round(g.reduce((s, x) => s + (x._sum.workMinutes ?? 0), 0) / 6) / 10,
      overtimeHours: Math.round(g.reduce((s, x) => s + (x._sum.overtimeMinutes ?? 0), 0) / 6) / 10,
      attendanceRate: total ? Math.round(((present + late + half * 0.5) / total) * 1000) / 10 : 0,
    };
  }).sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));
  const totals = rows.reduce((t, r2) => ({ present: t.present + r2.present, late: t.late + r2.late, halfDay: t.halfDay + r2.halfDay, absent: t.absent + r2.absent }), { present: 0, late: 0, halfDay: 0, absent: 0 });
  res.json({ month: m, totals, rows });
}));

/** HR manual mark / correction */
const markSchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY']),
  workMinutes: z.number().int().min(0).max(1440).optional(),
  note: z.string().max(200).optional(),
});
r.post('/', requireRole('HR'), ah(async (req, res) => {
  const b = markSchema.parse(req.body);
  const date = dateOnly(b.date);
  if (date > today()) throw badRequest('Cannot mark attendance for a future date');
  const workMinutes = b.status === 'ABSENT' ? 0 : b.workMinutes ?? (b.status === 'HALF_DAY' ? 240 : 480);
  const rec = await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: b.employeeId, date } },
    update: { status: b.status, workMinutes, note: b.note },
    create: { employeeId: b.employeeId, date, status: b.status, workMinutes, note: b.note },
  });
  await audit(req.user!.id, 'ATTENDANCE_MARKED', 'Attendance', rec.id, `Marked ${b.status} on ${b.date} for employee ${b.employeeId}`);
  res.status(201).json(rec);
}));

export default r;
