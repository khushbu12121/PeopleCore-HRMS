import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { ah, badRequest } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { audit } from '../lib/audit';
import { pageParams, paged } from '../lib/paginate';

const r = Router();
r.use(requireRole('ADMIN'));

r.get('/audit-logs', ah(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req, 20);
  const where: Prisma.AuditLogWhereInput = {};
  if (req.query.entity) where.entity = String(req.query.entity);
  if (req.query.action) where.action = String(req.query.action);
  const q = String(req.query.q ?? '').trim();
  if (q) where.description = { contains: q, mode: 'insensitive' };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, skip, take, orderBy: { createdAt: 'desc' }, include: { user: { select: { email: true, role: true } } } }),
    prisma.auditLog.count({ where }),
  ]);
  res.json(paged(items, total, page, pageSize));
}));

r.get('/users', ah(async (_req, res) => {
  res.json(await prisma.user.findMany({
    select: { id: true, email: true, role: true, isActive: true, createdAt: true, employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
    orderBy: { email: 'asc' },
  }));
}));

r.patch('/users/:id/role', ah(async (req, res) => {
  const { role } = z.object({ role: z.enum(['EMPLOYEE', 'MANAGER', 'HR', 'PAYROLL', 'ADMIN']) }).parse(req.body);
  if (req.params.id === req.user!.id) throw badRequest('You cannot change your own role');
  const before = await prisma.user.findUniqueOrThrow({ where: { id: req.params.id } });

  if (before.role === 'ADMIN' && role !== 'ADMIN' && before.isActive) {
    const activeAdmins = await prisma.user.count({
      where: { role: 'ADMIN', isActive: true },
    });

    if (activeAdmins <= 1) {
      throw badRequest('Cannot demote the last active administrator');
    }
  }

  const u = await prisma.user.update({ where: { id: req.params.id }, data: { role } });
  await audit(req.user!.id, 'ROLE_CHANGED', 'User', u.id, `${u.email}: ${before.role} → ${role}`);
  res.json({ id: u.id, email: u.email, role: u.role });
}));

export default r;
