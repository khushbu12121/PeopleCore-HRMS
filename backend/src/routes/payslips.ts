import { Router } from 'express';
import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { ah, forbidden, notFound } from '../lib/errors';

const r = Router();
const canSeeAll = (role: string) => ['ADMIN', 'PAYROLL', 'HR'].includes(role);
const include = {
  entry: {
    include: {
      run: { select: { periodYear: true, periodMonth: true, status: true, workingDays: true } },
      employee: {
        select: {
          id: true, employeeCode: true, firstName: true, lastName: true, email: true, joiningDate: true,
          department: { select: { name: true } }, designation: { select: { title: true } },
        },
      },
    },
  },
} satisfies Prisma.PayslipInclude;

r.get('/', ah(async (req, res) => {
  const u = req.user!;
  const where: Prisma.PayslipWhereInput = {};
  const mineOnly = !canSeeAll(u.role) || req.query.scope === 'mine';
  if (mineOnly) {
    if (!u.employeeId) return res.json([]);
    where.entry = { employeeId: u.employeeId };
  } else if (req.query.runId) where.entry = { runId: String(req.query.runId) };
  const q = String(req.query.q ?? '').trim();
  if (q && !mineOnly) where.entry = { ...(where.entry as object), employee: { OR: [{ firstName: { contains: q, mode: 'insensitive' } }, { lastName: { contains: q, mode: 'insensitive' } }, { employeeCode: { contains: q, mode: 'insensitive' } }] } };
  const list = await prisma.payslip.findMany({ where, include, orderBy: [{ issuedAt: 'desc' }, { number: 'asc' }], take: 200 });
  res.json(list);
}));

r.get('/:id', ah(async (req, res) => {
  const p = await prisma.payslip.findUnique({ where: { id: req.params.id }, include });
  if (!p) throw notFound('Payslip not found');
  if (!canSeeAll(req.user!.role) && p.entry.employeeId !== req.user!.employeeId) throw forbidden('You can only view your own payslips');
  res.json(p);
}));

export default r;
