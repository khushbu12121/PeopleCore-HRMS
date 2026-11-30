import { Request } from 'express';
import { prisma } from './prisma';
import { forbidden } from './errors';

/** Direct reports of an employee. */
export async function teamIds(employeeId: string | null): Promise<string[]> {
  if (!employeeId) return [];
  const reports = await prisma.employee.findMany({ where: { managerId: employeeId }, select: { id: true } });
  return reports.map((r) => r.id);
}

/**
 * Employee IDs the current user may see for personal-records modules
 * (attendance, leave, reviews, documents). null = unrestricted.
 */
export async function visibleEmployeeIds(req: Request): Promise<string[] | null> {
  const u = req.user!;
  if (u.role === 'ADMIN' || u.role === 'HR') return null;
  const self = u.employeeId ? [u.employeeId] : [];
  if (u.role === 'MANAGER') return [...self, ...(await teamIds(u.employeeId))];
  return self;
}

export async function assertCanView(req: Request, employeeId: string) {
  const ids = await visibleEmployeeIds(req);
  if (ids && !ids.includes(employeeId)) throw forbidden('You can only access your own or your team’s records');
}

export function requireEmployee(req: Request): string {
  if (!req.user?.employeeId) throw forbidden('Your account is not linked to an employee profile');
  return req.user.employeeId;
}
