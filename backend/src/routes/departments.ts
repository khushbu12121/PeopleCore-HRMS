import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, badRequest, conflict, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { audit } from '../lib/audit';

const r = Router();
const deptSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/, 'Code must be 2-10 letters/digits'),
  description: z.string().trim().max(300).optional().nullable(),
  headId: z.string().optional().nullable(),
});

r.get('/', ah(async (_req, res) => {
  const depts = await prisma.department.findMany({
    include: {
      head: { select: { id: true, firstName: true, lastName: true } },
      designations: { orderBy: { level: 'asc' }, include: { _count: { select: { employees: true } } } },
      _count: { select: { employees: { where: { status: { in: ['ACTIVE', 'ONBOARDING'] } } } } },
    },
    orderBy: { name: 'asc' },
  });
  res.json(depts);
}));

r.post('/', requireRole('HR'), ah(async (req, res) => {
  const body = deptSchema.parse(req.body);
  const d = await prisma.department.create({ data: body });
  await audit(req.user!.id, 'DEPARTMENT_CREATED', 'Department', d.id, `Created department ${d.name}`);
  res.status(201).json(d);
}));

r.put('/:id', requireRole('HR'), ah(async (req, res) => {
  const body = deptSchema.partial().parse(req.body);
  const d = await prisma.department.update({ where: { id: req.params.id }, data: body });
  await audit(req.user!.id, 'DEPARTMENT_UPDATED', 'Department', d.id, `Updated department ${d.name}`);
  res.json(d);
}));

r.delete('/:id', requireRole('HR'), ah(async (req, res) => {
  const count = await prisma.employee.count({ where: { departmentId: req.params.id } });
  if (count > 0) throw conflict('Cannot delete a department that still has employees');
  const d = await prisma.department.delete({ where: { id: req.params.id } });
  await audit(req.user!.id, 'DEPARTMENT_DELETED', 'Department', d.id, `Deleted department ${d.name}`);
  res.json({ ok: true });
}));

/* Designations */
const desigSchema = z.object({ title: z.string().trim().min(2).max(80), level: z.number().int().min(1).max(10).default(1), departmentId: z.string().min(1) });

r.get('/designations/all', ah(async (_req, res) => {
  res.json(await prisma.designation.findMany({ include: { department: { select: { name: true } } }, orderBy: [{ departmentId: 'asc' }, { level: 'asc' }] }));
}));

r.post('/designations', requireRole('HR'), ah(async (req, res) => {
  const body = desigSchema.parse(req.body);
  if (!(await prisma.department.findUnique({ where: { id: body.departmentId } }))) throw badRequest('Unknown department');
  const d = await prisma.designation.create({ data: body });
  await audit(req.user!.id, 'DESIGNATION_CREATED', 'Designation', d.id, `Created designation ${d.title}`);
  res.status(201).json(d);
}));

r.delete('/designations/:id', requireRole('HR'), ah(async (req, res) => {
  const d = await prisma.designation.findUnique({ where: { id: req.params.id }, include: { _count: { select: { employees: true } } } });
  if (!d) throw notFound();
  if (d._count.employees > 0) throw conflict('Designation is assigned to employees');
  await prisma.designation.delete({ where: { id: d.id } });
  res.json({ ok: true });
}));

export default r;
