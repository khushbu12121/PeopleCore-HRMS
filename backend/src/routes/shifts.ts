import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, conflict } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { audit } from '../lib/audit';
import { shiftDuration } from '../lib/dates';

const r = Router();
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const shiftSchema = z.object({ name: z.string().trim().min(2).max(50), startTime: hm, endTime: hm, graceMinutes: z.number().int().min(0).max(120).default(15) })
  .refine((s) => s.startTime !== s.endTime, { message: 'Start and end time cannot be equal', path: ['endTime'] });

const withMeta = <T extends { startTime: string; endTime: string }>(s: T) => {
  const durationMinutes = shiftDuration(s.startTime, s.endTime);
  return { ...s, durationMinutes, overnight: s.endTime <= s.startTime };
};

r.get('/', ah(async (_req, res) => {
  const shifts = await prisma.shift.findMany({
    include: { employees: { where: { status: { in: ['ACTIVE', 'ONBOARDING'] } }, select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
    orderBy: { startTime: 'asc' },
  });
  res.json(shifts.map(withMeta));
}));

r.post('/', requireRole('HR'), ah(async (req, res) => {
  const s = await prisma.shift.create({ data: shiftSchema.parse(req.body) });
  await audit(req.user!.id, 'SHIFT_CREATED', 'Shift', s.id, `Created shift ${s.name} (${s.startTime}-${s.endTime})`);
  res.status(201).json(withMeta(s));
}));

r.put('/:id', requireRole('HR'), ah(async (req, res) => {
  const s = await prisma.shift.update({ where: { id: req.params.id }, data: shiftSchema.parse(req.body) });
  res.json(withMeta(s));
}));

r.post('/:id/assign', requireRole('HR'), ah(async (req, res) => {
  const { employeeIds } = z.object({ employeeIds: z.array(z.string()).min(1) }).parse(req.body);
  const s = await prisma.shift.findUniqueOrThrow({ where: { id: req.params.id } });
  const r2 = await prisma.employee.updateMany({ where: { id: { in: employeeIds } }, data: { shiftId: s.id } });
  await audit(req.user!.id, 'SHIFT_ASSIGNED', 'Shift', s.id, `Assigned ${r2.count} employee(s) to ${s.name}`);
  res.json({ updated: r2.count });
}));

r.delete('/:id', requireRole('HR'), ah(async (req, res) => {
  const n = await prisma.employee.count({ where: { shiftId: req.params.id } });
  if (n > 0) throw conflict('Reassign employees before deleting this shift');
  await prisma.shift.delete({ where: { id: req.params.id } });
  res.json({ ok: true });
}));

export default r;
