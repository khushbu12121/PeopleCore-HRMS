import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';

export interface AuthUser { id: string; email: string; role: Role; employeeId: string | null }
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { user?: AuthUser } }
}

export const JWT_SECRET = () => {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be configured and at least 32 characters long');
  }

  return secret;
};

export function signToken(u: AuthUser) {
  return jwt.sign({ sub: u.id, role: u.role, employeeId: u.employeeId, email: u.email }, JWT_SECRET(), { expiresIn: '8h' });
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET()) as jwt.JwtPayload;
    // Re-read the user so role changes / deactivation take effect immediately
    const user = await prisma.user.findUnique({ where: { id: String(payload.sub) } });
    if (!user || !user.isActive) return res.status(401).json({ error: 'Account inactive or not found' });
    req.user = { id: user.id, email: user.email, role: user.role, employeeId: user.employeeId };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export const requireRole = (...roles: Role[]) => (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'ADMIN' && !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission to perform this action' });
  }
  next();
};

export const isPrivileged = (role: Role) => role === 'ADMIN' || role === 'HR';

