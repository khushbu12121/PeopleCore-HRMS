import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, badRequest, forbidden, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { teamIds, visibleEmployeeIds } from '../lib/scope';
import { audit } from '../lib/audit';

const r = Router();
const include = {
  employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
  reviewer: { select: { id: true, firstName: true, lastName: true } },
};

r.get('/', ah(async (req, res) => {
  const ids = await visibleEmployeeIds(req);
  const where: Record<string, unknown> = {};
  if (ids) where.OR = [{ employeeId: { in: ids } }, { reviewerId: req.user!.employeeId ?? '' }];
  if (req.query.period) where.period = String(req.query.period);
  if (req.query.employeeId) where.employeeId = String(req.query.employeeId);
  res.json(await prisma.performanceReview.findMany({ where, include, orderBy: { createdAt: 'desc' } }));
}));

const schema = z.object({
  employeeId: z.string().min(1, 'Employee is required'),
  period: z.string().regex(/^\d{4}-(H1|H2|Q[1-4])$/, 'Period must look like 2026-H1 or 2026-Q3'),
  rating: z.number().int().min(1, 'Rating must be 1-5').max(5, 'Rating must be 1-5'),
  strengths: z.string().trim().min(3),
  improvements: z.string().trim().min(3),
  comments: z.string().trim().max(1000).optional(),
  status: z.enum(['DRAFT', 'SUBMITTED']).default('SUBMITTED'),
});

r.post('/', requireRole('MANAGER', 'HR'), ah(async (req, res) => {
  const b = schema.parse(req.body);
  const u = req.user!;
  if (!u.employeeId) throw forbidden('Reviewer must have an employee profile');
  if (b.employeeId === u.employeeId) throw badRequest('You cannot review yourself');
  if (u.role === 'MANAGER' && !(await teamIds(u.employeeId)).includes(b.employeeId)) throw forbidden('Managers can only review their direct reports');
  const rev = await prisma.performanceReview.create({ data: { ...b, reviewerId: u.employeeId }, include });
  await audit(u.id, 'REVIEW_CREATED', 'PerformanceReview', rev.id, `Review ${b.period} for ${rev.employee.firstName} ${rev.employee.lastName} (rating ${b.rating})`);
  res.status(201).json(rev);
}));

r.post('/:id/acknowledge', ah(async (req, res) => {
  const rev = await prisma.performanceReview.findUnique({ where: { id: req.params.id } });
  if (!rev) throw notFound();
  if (rev.employeeId !== req.user!.employeeId) throw forbidden('Only the reviewed employee can acknowledge');
  if (rev.status !== 'SUBMITTED') throw badRequest('Only submitted reviews can be acknowledged');
  res.json(await prisma.performanceReview.update({ where: { id: rev.id }, data: { status: 'ACKNOWLEDGED' }, include }));
}));

r.put('/:id', ah(async (req, res) => {
  const rev = await prisma.performanceReview.findUnique({ where: { id: req.params.id } });
  if (!rev) throw notFound();
  if (rev.reviewerId !== req.user!.employeeId && !['ADMIN', 'HR'].includes(req.user!.role)) throw forbidden('Only the reviewer can edit this review');
  if (rev.status === 'ACKNOWLEDGED') throw badRequest('Acknowledged reviews are locked');
  const b = schema.omit({ employeeId: true, period: true }).partial().parse(req.body);
  res.json(await prisma.performanceReview.update({ where: { id: rev.id }, data: b, include }));
}));

export default r;
