import { Prisma } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, notFound } from '../lib/errors';
import { audit } from '../lib/audit';
import { addDays, businessDaysBetween, monthRange } from '../lib/dates';
import { calculatePayroll, workingDaysInMonth } from './payrollEngine';
import { formatPaise } from '../lib/money';

const runInclude = {
  entries: {
    include: {
      employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true, department: { select: { name: true } } } },
      payslip: true,
    },
    orderBy: { employee: { employeeCode: 'asc' } },
  },
} satisfies Prisma.PayrollRunInclude;

/** Create (or return the existing) payroll run for a period. Safe to call repeatedly. */
export async function createRun(year: number, month: number, actorId?: string) {
  if (month < 1 || month > 12) throw badRequest('month must be 1-12');
  const existing = await prisma.payrollRun.findUnique({ where: { periodYear_periodMonth: { periodYear: year, periodMonth: month } } });
  if (existing) return { run: existing, created: false };
  try {
    const run = await prisma.payrollRun.create({ data: { periodYear: year, periodMonth: month, workingDays: workingDaysInMonth(year, month) } });
    await audit(actorId, 'PAYROLL_RUN_CREATED', 'PayrollRun', run.id, `Payroll run created for ${year}-${String(month).padStart(2, '0')}`);
    return { run, created: true };
  } catch (e) {
    // Concurrent request created it first — the unique constraint protects us.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const run = await prisma.payrollRun.findUniqueOrThrow({ where: { periodYear_periodMonth: { periodYear: year, periodMonth: month } } });
      return { run, created: false };
    }
    throw e;
  }
}

/** Gather per-employee inputs for a period from attendance, leave and salary components. */
async function gatherInputs(year: number, month: number) {
  const { start, end } = monthRange(year, month);
  const workingDays = workingDaysInMonth(year, month);
  const employees = await prisma.employee.findMany({
    where: { status: { in: ['ACTIVE', 'ONBOARDING'] }, joiningDate: { lte: end } },
    include: { salaryComponents: { where: { active: true } } },
    orderBy: { employeeCode: 'asc' },
  });
  const globalComponents = await prisma.salaryComponent.findMany({ where: { employeeId: null, active: true } });
  const overtime = await prisma.attendance.groupBy({
    by: ['employeeId'], where: { date: { gte: start, lte: end } }, _sum: { overtimeMinutes: true },
  });
  const absences = await prisma.attendance.groupBy({
    by: ['employeeId'], where: { date: { gte: start, lte: end }, status: 'ABSENT' }, _count: { _all: true },
  });
  const unpaidLeaves = await prisma.leaveRequest.findMany({
    where: { status: 'APPROVED', leaveType: { paid: false }, startDate: { lte: end }, endDate: { gte: start } },
  });

  return employees.map((emp) => {
    let unpaidDays = absences.find((a) => a.employeeId === emp.id)?._count._all ?? 0;
    for (const l of unpaidLeaves.filter((x) => x.employeeId === emp.id)) {
      const s = l.startDate > start ? l.startDate : start;
      const e = l.endDate < end ? l.endDate : end;
      unpaidDays += businessDaysBetween(s, e);
    }
    // Pro-rate mid-month joiners: working days before joining are unpaid.
    if (emp.joiningDate > start) unpaidDays += businessDaysBetween(start, addDays(emp.joiningDate, -1));
    return {
      employee: emp,
      input: {
        basic: emp.basicSalary,
        components: [...globalComponents, ...emp.salaryComponents].map((c) => ({ name: c.name, kind: c.kind, calcType: c.calcType, value: c.value })),
        workingDays,
        overtimeMinutes: overtime.find((o) => o.employeeId === emp.id)?._sum.overtimeMinutes ?? 0,
        unpaidDays,
      },
    };
  });
}

/** Preview calculations without persisting anything. */
export async function previewRun(year: number, month: number) {
  const rows = await gatherInputs(year, month);
  return rows.map(({ employee, input }) => ({
    employeeId: employee.id, employeeCode: employee.employeeCode, name: `${employee.firstName} ${employee.lastName}`,
    ...calculatePayroll(input),
  }));
}

/**
 * Process a payroll run. Idempotent: a run that is already PROCESSED/PAID is returned as-is.
 * The DRAFT→PROCESSED transition is a conditional update inside a transaction, and
 * (runId, employeeId) is unique in the DB, so duplicate entries are impossible even under concurrency.
 */
export async function processRun(runId: string, actorId?: string) {
  const run = await prisma.payrollRun.findUnique({ where: { id: runId } });
  if (!run) throw notFound('Payroll run not found');
  if (run.status !== 'DRAFT') {
    return { run: await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId }, include: runInclude }), alreadyProcessed: true };
  }
  const rows = await gatherInputs(run.periodYear, run.periodMonth);
  if (rows.length === 0) throw badRequest('No eligible employees for this period');
  const period = `${run.periodYear}${String(run.periodMonth).padStart(2, '0')}`;

  const claimed = await prisma.$transaction(async (tx) => {
    const claim = await tx.payrollRun.updateMany({ where: { id: runId, status: 'DRAFT' }, data: { status: 'PROCESSED' } });
    if (claim.count === 0) return false; // someone else processed it concurrently
    let totalGross = 0, totalDeductions = 0, totalNet = 0;
    for (const { employee, input } of rows) {
      const r = calculatePayroll(input);
      totalGross += r.gross; totalDeductions += r.deductions; totalNet += r.net;
      const entry = await tx.payrollEntry.create({
        data: {
          runId, employeeId: employee.id, basic: r.basic, allowances: r.allowances, bonus: r.bonus,
          overtimePay: r.overtimePay, overtimeMinutes: r.overtimeMinutes, unpaidDays: r.unpaidDays,
          unpaidDeduction: r.unpaidDeduction, gross: r.gross, deductions: r.deductions, net: r.net,
          breakdown: r.lines as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.payslip.create({ data: { entryId: entry.id, number: `PS-${period}-${employee.employeeCode}` } });
    }
    await tx.payrollRun.update({
      where: { id: runId },
      data: { totalGross, totalDeductions, totalNet, employeeCount: rows.length, processedAt: new Date(), processedById: actorId, workingDays: rows[0].input.workingDays },
    });
    return { totalNet, count: rows.length };
  }, { timeout: 30000 });

  const full = await prisma.payrollRun.findUniqueOrThrow({ where: { id: runId }, include: runInclude });
  if (!claimed) return { run: full, alreadyProcessed: true };
  await audit(actorId, 'PAYROLL_PROCESSED', 'PayrollRun', runId,
    `Payroll ${run.periodYear}-${String(run.periodMonth).padStart(2, '0')} processed for ${claimed.count} employees, net ${formatPaise(claimed.totalNet)}`);
  return { run: full, alreadyProcessed: false };
}

export async function markPaid(runId: string, actorId?: string) {
  const run = await prisma.payrollRun.findUnique({ where: { id: runId } });
  if (!run) throw notFound('Payroll run not found');
  if (run.status === 'DRAFT') throw conflict('Process the payroll run before marking it as paid');
  if (run.status === 'PAID') return run;
  const updated = await prisma.payrollRun.update({ where: { id: runId }, data: { status: 'PAID', paidAt: new Date() } });
  await audit(actorId, 'PAYROLL_PAID', 'PayrollRun', runId, `Payroll ${run.periodYear}-${String(run.periodMonth).padStart(2, '0')} marked as paid`);
  return updated;
}

/** Only DRAFT runs can be deleted; processed runs are immutable records. */
export async function deleteDraftRun(runId: string, actorId?: string) {
  const run = await prisma.payrollRun.findUnique({ where: { id: runId } });
  if (!run) throw notFound('Payroll run not found');
  if (run.status !== 'DRAFT') throw conflict('Only draft payroll runs can be deleted');
  await prisma.payrollRun.delete({ where: { id: runId } });
  await audit(actorId, 'PAYROLL_RUN_DELETED', 'PayrollRun', runId, `Draft payroll run ${run.periodYear}-${run.periodMonth} deleted`);
}

export { runInclude };
