import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { createRun, deleteDraftRun, markPaid, previewRun, processRun, runInclude } from '../services/payrollService';
import { audit } from '../lib/audit';

const r = Router();
r.use(requireRole('PAYROLL'));

const periodSchema = z.object({ year: z.coerce.number().int().min(2000).max(2100), month: z.coerce.number().int().min(1).max(12) });

r.get('/runs', ah(async (_req, res) => {
  res.json(await prisma.payrollRun.findMany({ orderBy: [{ periodYear: 'desc' }, { periodMonth: 'desc' }] }));
}));

r.post('/runs', ah(async (req, res) => {
  const { year, month } = periodSchema.parse(req.body);
  const { run, created } = await createRun(year, month, req.user!.id);
  res.status(created ? 201 : 200).json({ ...run, created });
}));

r.get('/runs/:id', ah(async (req, res) => {
  const run = await prisma.payrollRun.findUnique({ where: { id: req.params.id }, include: runInclude });
  if (!run) throw notFound('Payroll run not found');
  res.json(run);
}));

r.post('/runs/:id/process', ah(async (req, res) => {
  const { run, alreadyProcessed } = await processRun(req.params.id, req.user!.id);
  res.json({ ...run, alreadyProcessed });
}));

r.post('/runs/:id/pay', ah(async (req, res) => res.json(await markPaid(req.params.id, req.user!.id))));
r.delete('/runs/:id', ah(async (req, res) => { await deleteDraftRun(req.params.id, req.user!.id); res.json({ ok: true }); }));

r.get('/preview', ah(async (req, res) => {
  const { year, month } = periodSchema.parse(req.query);
  res.json(await previewRun(year, month));
}));

/* Global salary components (configuration) */
const compSchema = z.object({
  name: z.string().trim().min(1),
  kind: z.enum(['ALLOWANCE', 'BONUS', 'DEDUCTION']),
  calcType: z.enum(['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS']),
  value: z.number().int().min(0),
  active: z.boolean().optional(),
}).refine((c) => !(c.kind !== 'DEDUCTION' && c.calcType === 'PERCENT_OF_GROSS'), { message: 'Earnings cannot be a percent of gross', path: ['calcType'] });

r.get('/components', ah(async (_req, res) => {
  res.json(await prisma.salaryComponent.findMany({
    where: { OR: [{ employeeId: null }, { active: true }] },
    include: { employee: { select: { employeeCode: true, firstName: true, lastName: true } } },
    orderBy: [{ employeeId: 'asc' }, { kind: 'asc' }, { name: 'asc' }],
  }));
}));
r.post('/components', ah(async (req, res) => {
  const c = await prisma.salaryComponent.create({ data: compSchema.parse(req.body) });
  await audit(req.user!.id, 'PAYROLL_CONFIG_CHANGED', 'SalaryComponent', c.id, `Created global component ${c.name}`);
  res.status(201).json(c);
}));
r.put('/components/:id', ah(async (req, res) => {
  const body = compSchema.parse(req.body);
  const c = await prisma.salaryComponent.update({ where: { id: req.params.id }, data: body });
  await audit(req.user!.id, 'PAYROLL_CONFIG_CHANGED', 'SalaryComponent', c.id, `Updated component ${c.name}`);
  res.json(c);
}));

export default r;
