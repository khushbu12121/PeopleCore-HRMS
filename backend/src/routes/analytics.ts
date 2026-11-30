import { Router } from 'express';
import { ah, ApiError } from '../lib/errors';
import { requireRole } from '../middleware/auth';

/** Thin authenticated proxy to the FastAPI workforce-analytics service. */
const r = Router();
const ALLOWED = ['headcount', 'departments', 'attendance', 'leave-utilization', 'hiring-trends', 'attrition', 'payroll-cost'];

r.get('/:name', requireRole('HR', 'MANAGER', 'PAYROLL'), ah(async (req, res) => {
  if (!ALLOWED.includes(req.params.name)) throw new ApiError(404, 'Unknown analytics report');
  const base = process.env.ANALYTICS_URL || 'http://localhost:8100';
  const qs = new URLSearchParams(req.query as Record<string, string>).toString();
  try {
    const resp = await fetch(`${base}/analytics/${req.params.name}${qs ? `?${qs}` : ''}`, {
      headers: { 'X-Service-Key': process.env.ANALYTICS_SERVICE_KEY || '' },
      signal: AbortSignal.timeout(8000),
    });
    const body = await resp.json();
    res.status(resp.status).json(body);
  } catch {
    throw new ApiError(503, 'Analytics service is unavailable. Start the FastAPI service on ANALYTICS_URL.');
  }
}));

r.post('/simulate/payroll', requireRole('PAYROLL', 'HR'), ah(async (req, res) => {
  const base = process.env.ANALYTICS_URL || 'http://localhost:8100';
  let resp: Response;
  try {
    resp = await fetch(`${base}/payroll/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Service-Key': process.env.ANALYTICS_SERVICE_KEY || '' },
      body: JSON.stringify(req.body), signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(503, 'Analytics service is unavailable');
  }
  res.status(resp.status).json(await resp.json());
}));

export default r;
