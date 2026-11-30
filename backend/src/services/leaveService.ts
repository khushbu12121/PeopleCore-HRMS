import { LeaveStatus } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { businessDaysBetween, dateOnly } from '../lib/dates';
import { audit } from '../lib/audit';
import { AuthUser } from '../middleware/auth';

export async function ensureBalance(employeeId: string, leaveTypeId: string, year: number) {
  const type = await prisma.leaveType.findUniqueOrThrow({ where: { id: leaveTypeId } });
  return prisma.leaveBalance.upsert({
    where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year } },
    update: {},
    create: { employeeId, leaveTypeId, year, allocated: type.annualQuota },
  });
}

export async function getBalances(employeeId: string, year: number) {
  const types = await prisma.leaveType.findMany({ orderBy: { name: 'asc' } });
  const pending = await prisma.leaveRequest.groupBy({
    by: ['leaveTypeId'],
    where: { employeeId, status: 'PENDING', startDate: { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31)) } },
    _sum: { days: true },
  });
  const result = [];
  for (const t of types) {
    const b = await ensureBalance(employeeId, t.id, year);
    const p = pending.find((x) => x.leaveTypeId === t.id)?._sum.days ?? 0;
    result.push({
      leaveTypeId: t.id, code: t.code, name: t.name, paid: t.paid, year,
      allocated: b.allocated, used: b.used, pending: p,
      available: t.paid ? b.allocated - b.used - p : null,
    });
  }
  return result;
}

export interface LeaveInput { leaveTypeId: string; startDate: string; endDate: string; reason: string }

export async function createLeaveRequest(employeeId: string, input: LeaveInput, actorUserId?: string) {
  let start: Date, end: Date;
  try {
    start = dateOnly(input.startDate);
    end = dateOnly(input.endDate);
  } catch {
    throw badRequest('Dates must be in YYYY-MM-DD format');
  }
  if (end < start) throw badRequest('End date must be on or after the start date');
  if (start.getUTCFullYear() !== end.getUTCFullYear()) throw badRequest('A leave request cannot span two calendar years; split it into two requests');
  const days = businessDaysBetween(start, end);
  if (days === 0) throw badRequest('The selected range contains no working days');

  const type = await prisma.leaveType.findUnique({ where: { id: input.leaveTypeId } });
  if (!type) throw badRequest('Unknown leave type');

  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
      startDate: { lte: end },
      endDate: { gte: start },
    },
  });
  if (overlap) throw conflict('This request overlaps with an existing pending or approved leave request');

  if (type.paid) {
    const year = start.getUTCFullYear();
    const balance = (await getBalances(employeeId, year)).find((b) => b.leaveTypeId === type.id)!;
    if (days > (balance.available ?? 0)) {
      throw badRequest(`Insufficient ${type.name} balance: requested ${days} day(s), available ${balance.available}`);
    }
  }

  const req = await prisma.leaveRequest.create({
    data: { employeeId, leaveTypeId: type.id, startDate: start, endDate: end, days, reason: input.reason },
    include: { leaveType: true },
  });
  await audit(actorUserId, 'LEAVE_REQUESTED', 'LeaveRequest', req.id, `${type.name} for ${days} day(s) from ${input.startDate} to ${input.endDate}`);
  return req;
}

export async function decideLeave(requestId: string, actor: AuthUser, approve: boolean, note?: string) {
  const request = await prisma.leaveRequest.findUnique({ where: { id: requestId }, include: { employee: true, leaveType: true } });
  if (!request) throw notFound('Leave request not found');
  if (request.status !== 'PENDING') throw conflict(`Request is already ${request.status.toLowerCase()}`);
  if (actor.employeeId && actor.employeeId === request.employeeId) throw forbidden('You cannot approve or reject your own leave request');
  const canDecide =
    actor.role === 'ADMIN' || actor.role === 'HR' ||
    (actor.role === 'MANAGER' && !!actor.employeeId && request.employee.managerId === actor.employeeId);
  if (!canDecide) throw forbidden('Only HR or the employee’s manager can decide this request');

  const updated = await prisma.$transaction(async (tx) => {
    if (approve) {
      const year = request.startDate.getUTCFullYear();
      const bal = await tx.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: request.employeeId, leaveTypeId: request.leaveTypeId, year } },
        update: {},
        create: { employeeId: request.employeeId, leaveTypeId: request.leaveTypeId, year, allocated: request.leaveType.annualQuota },
      });
      if (request.leaveType.paid && bal.allocated - bal.used < request.days) {
        throw badRequest('Insufficient leave balance to approve this request');
      }
      await tx.leaveBalance.update({ where: { id: bal.id }, data: { used: { increment: request.days } } });
    }
    return tx.leaveRequest.update({
      where: { id: requestId },
      data: { status: approve ? 'APPROVED' : 'REJECTED', approverId: actor.employeeId, decisionNote: note, decidedAt: new Date() },
      include: { leaveType: true, employee: { select: { firstName: true, lastName: true } } },
    });
  });
  await audit(actor.id, approve ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED', 'LeaveRequest', requestId,
    `${request.leaveType.name} (${request.days} day(s)) for ${request.employee.firstName} ${request.employee.lastName} ${approve ? 'approved' : 'rejected'}`);
  return updated;
}
