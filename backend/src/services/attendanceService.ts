import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { dateOnly, hmToMinutes, shiftDuration } from '../lib/dates';

export const DEFAULT_SHIFT = { startTime: '09:00', endTime: '18:00', graceMinutes: 15 };

/** Late if arrival is more than `grace` minutes after shift start (overnight-safe, early arrivals are on time). */
export function isLate(arrival: Date, startTime: string, grace: number): boolean {
  const nowMin = arrival.getHours() * 60 + arrival.getMinutes();
  const diff = (nowMin - hmToMinutes(startTime) + 1440) % 1440;
  return diff > grace && diff < 720;
}

export async function checkIn(employeeId: string, now = new Date()) {
  const emp = await prisma.employee.findUnique({ where: { id: employeeId }, include: { shift: true } });
  if (!emp) throw notFound('Employee not found');
  if (!['ACTIVE', 'ONBOARDING'].includes(emp.status)) throw badRequest('Inactive employees cannot check in');
  const shift = emp.shift ?? DEFAULT_SHIFT;
  const date = dateOnly(now);
  const existing = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date } } });
  if (existing?.checkIn) throw conflict('Already checked in today');
  if (existing) throw conflict(`Attendance for today is already recorded as ${existing.status}`);
  return prisma.attendance.create({
    data: { employeeId, date, checkIn: now, status: isLate(now, shift.startTime, shift.graceMinutes) ? 'LATE' : 'PRESENT' },
  });
}

export async function checkOut(employeeId: string, now = new Date()) {
  const emp = await prisma.employee.findUnique({ where: { id: employeeId }, include: { shift: true } });
  if (!emp) throw notFound('Employee not found');
  const shift = emp.shift ?? DEFAULT_SHIFT;
  // Open record within the last 20h — supports overnight shifts that end the next day
  const open = await prisma.attendance.findFirst({
    where: { employeeId, checkIn: { not: null, gte: new Date(now.getTime() - 20 * 3600_000) }, checkOut: null },
    orderBy: { checkIn: 'desc' },
  });
  if (!open) {
    const todays = await prisma.attendance.findUnique({ where: { employeeId_date: { employeeId, date: dateOnly(now) } } });
    if (todays?.checkOut) throw conflict('Already checked out today');
    throw badRequest('You must check in before checking out');
  }
  const workMinutes = Math.max(0, Math.floor((now.getTime() - open.checkIn!.getTime()) / 60000));
  const shiftMinutes = shiftDuration(shift.startTime, shift.endTime);
  const status = workMinutes < shiftMinutes / 2 ? 'HALF_DAY' : open.status;
  return prisma.attendance.update({
    where: { id: open.id },
    data: { checkOut: now, workMinutes, overtimeMinutes: Math.max(0, workMinutes - shiftMinutes), status },
  });
}
