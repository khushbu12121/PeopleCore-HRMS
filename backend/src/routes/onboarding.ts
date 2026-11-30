import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { ah, badRequest, forbidden, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { audit } from '../lib/audit';
import { ONBOARDING_TEMPLATE } from './employees';

const r = Router();

const summarize = <T extends { onboardingTasks: { completed: boolean }[] }>(e: T) => {
  const done = e.onboardingTasks.filter((t) => t.completed).length;
  const total = e.onboardingTasks.length;
  return { ...e, progress: total ? Math.round((done / total) * 100) : 0, completedTasks: done, totalTasks: total };
};

r.get('/', requireRole('HR', 'MANAGER'), ah(async (req, res) => {
  const includeCompleted = req.query.all === 'true';
  const list = await prisma.employee.findMany({
    where: includeCompleted ? { onboardingTasks: { some: {} } } : { status: 'ONBOARDING' },
    include: {
      onboardingTasks: { orderBy: { sortOrder: 'asc' } },
      department: { select: { name: true } }, designation: { select: { title: true } },
    },
    orderBy: { joiningDate: 'desc' },
  });
  res.json(list.map(summarize));
}));

r.get('/me', ah(async (req, res) => {
  if (!req.user!.employeeId) return res.json(null);
  const e = await prisma.employee.findUniqueOrThrow({ where: { id: req.user!.employeeId }, include: { onboardingTasks: { orderBy: { sortOrder: 'asc' } } } });
  res.json(summarize(e));
}));

r.patch('/tasks/:id', ah(async (req, res) => {
  const task = await prisma.onboardingTask.findUnique({ where: { id: req.params.id } });
  if (!task) throw notFound('Task not found');
  const u = req.user!;
  const selfAllowed = task.employeeId === u.employeeId && task.category === 'PERSONAL_INFO';
  if (!['HR', 'ADMIN'].includes(u.role) && !selfAllowed) throw forbidden();
  const completed = Boolean(req.body?.completed);
  const updated = await prisma.onboardingTask.update({ where: { id: task.id }, data: { completed, completedAt: completed ? new Date() : null } });
  res.json(updated);
}));

/** Start onboarding for an existing employee (creates the standard checklist if missing) */
r.post('/:employeeId/start', requireRole('HR'), ah(async (req, res) => {
  const emp = await prisma.employee.findUnique({ where: { id: req.params.employeeId } });
  if (!emp) throw notFound('Employee not found');
  await prisma.onboardingTask.createMany({ data: ONBOARDING_TEMPLATE.map((t, i) => ({ ...t, sortOrder: i, employeeId: emp.id })), skipDuplicates: true });
  await prisma.employee.update({ where: { id: emp.id }, data: { status: 'ONBOARDING' } });
  res.json({ ok: true });
}));

r.post('/:employeeId/complete', requireRole('HR'), ah(async (req, res) => {
  const emp = await prisma.employee.findUnique({ where: { id: req.params.employeeId }, include: { onboardingTasks: true } });
  if (!emp) throw notFound('Employee not found');
  if (emp.onboardingTasks.some((t) => !t.completed)) throw badRequest('All checklist tasks must be completed first');
  await prisma.employee.update({ where: { id: emp.id }, data: { status: 'ACTIVE' } });
  await audit(req.user!.id, 'ONBOARDING_COMPLETED', 'Employee', emp.id, `${emp.firstName} ${emp.lastName} completed onboarding and is now ACTIVE`);
  res.json({ ok: true });
}));

export default r;
