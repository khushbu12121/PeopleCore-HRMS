import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { ah, conflict, forbidden, notFound } from '../lib/errors';
import { assertCanView, requireEmployee, teamIds, visibleEmployeeIds } from '../lib/scope';
import { createLeaveRequest, decideLeave, getBalances } from '../services/leaveService';
import { pageParams, paged } from '../lib/paginate';
import { audit } from '../lib/audit';

const r = Router();

r.get('/types', ah(async (_req, res) => res.json(await prisma.leaveType.findMany({ orderBy: { name: 'asc' } }))));

r.get('/balances', ah(async (req, res) => {
  const employeeId = req.query.employeeId ? String(req.query.employeeId) : requireEmployee(req);
  await assertCanView(req, employeeId);
  const year = parseInt(String(req.query.year ?? new Date().getFullYear()), 10);
  res.json(await getBalances(employeeId, year));
}));

/** ?scope=mine|team|all &status= */
r.get('/requests', ah(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req, 10);
  const u = req.user!;
  const scope = String(req.query.scope ?? 'mine');
  const where: Prisma.LeaveRequestWhereInput = {};
  if (scope === 'mine') where.employeeId = requireEmployee(req);
  else if (scope === 'team') {
    if (u.role === 'EMPLOYEE') throw forbidden();
    const ids = u.role === 'MANAGER' ? await teamIds(u.employeeId) : await visibleEmployeeIds(req);
    if (ids) where.employeeId = { in: ids };
    if (u.employeeId) where.NOT = { employeeId: u.employeeId };
  } else throw forbidden('Unknown scope');
  if (req.query.status) where.status = String(req.query.status) as Prisma.EnumLeaveStatusFilter['equals'];
  const [items, total] = await Promise.all([
    prisma.leaveRequest.findMany({
      where, skip, take, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        leaveType: true,
        employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
        approver: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.leaveRequest.count({ where }),
  ]);
  res.json(paged(items, total, page, pageSize));
}));

const reqSchema = z.object({
  leaveTypeId: z.string().min(1, 'Leave type is required'),
  startDate: z.string().min(1, 'Start date is required'),
  endDate: z.string().min(1, 'End date is required'),
  reason: z.string().trim().min(3, 'Please give a reason').max(500),
  employeeId: z.string().optional(),
});

r.post('/requests', ah(async (req, res) => {
  const body = reqSchema.parse(req.body);
  let employeeId = req.user!.employeeId;
  if (body.employeeId && body.employeeId !== employeeId) {
    if (!['HR', 'ADMIN'].includes(req.user!.role)) throw forbidden('Only HR can file leave on behalf of others');
    employeeId = body.employeeId;
  }
  if (!employeeId) throw forbidden('Your account is not linked to an employee profile');
  res.status(201).json(await createLeaveRequest(employeeId, body, req.user!.id));
}));

const decisionSchema = z.object({ note: z.string().max(300).optional() });
r.post('/requests/:id/approve', ah(async (req, res) => res.json(await decideLeave(req.params.id, req.user!, true, decisionSchema.parse(req.body ?? {}).note))));
r.post('/requests/:id/reject', ah(async (req, res) => res.json(await decideLeave(req.params.id, req.user!, false, decisionSchema.parse(req.body ?? {}).note))));

r.post('/requests/:id/cancel', ah(async (req, res) => {
  const lr = await prisma.leaveRequest.findUnique({ where: { id: req.params.id } });
  if (!lr) throw notFound('Leave request not found');
  if (lr.employeeId !== req.user!.employeeId) throw forbidden('You can only cancel your own requests');
  if (lr.status !== 'PENDING') throw conflict('Only pending requests can be cancelled');
  const updated = await prisma.leaveRequest.update({ where: { id: lr.id }, data: { status: 'CANCELLED' } });
  await audit(req.user!.id, 'LEAVE_CANCELLED', 'LeaveRequest', lr.id, 'Leave request cancelled by employee');
  res.json(updated);
}));

export default r;
