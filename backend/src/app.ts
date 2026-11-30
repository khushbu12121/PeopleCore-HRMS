import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { authenticate } from './middleware/auth';
import { errorHandler } from './lib/errors';
import { openapi } from './openapi';
import authRoutes from './routes/auth';
import employeeRoutes from './routes/employees';
import departmentRoutes from './routes/departments';
import shiftRoutes from './routes/shifts';
import attendanceRoutes from './routes/attendance';
import leaveRoutes from './routes/leaves';
import payrollRoutes from './routes/payroll';
import payslipRoutes from './routes/payslips';
import performanceRoutes from './routes/performance';
import documentRoutes from './routes/documents';
import onboardingRoutes from './routes/onboarding';
import adminRoutes from './routes/admin';
import dashboardRoutes from './routes/dashboard';
import analyticsRoutes from './routes/analytics';

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:3100').split(','), exposedHeaders: ['Content-Disposition'] }));
  app.use(express.json({ limit: '1mb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'peoplecore-api' }));
  app.get('/api/docs.json', (_req, res) => res.json(openapi));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'PeopleCore API' }));

  app.use('/api/auth', authRoutes);
  app.use('/api', authenticate);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/employees', employeeRoutes);
  app.use('/api/departments', departmentRoutes);
  app.use('/api/shifts', shiftRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/leaves', leaveRoutes);
  app.use('/api/payroll', payrollRoutes);
  app.use('/api/payslips', payslipRoutes);
  app.use('/api/performance', performanceRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/onboarding', onboardingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/analytics', analyticsRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found' }));
  app.use(errorHandler);
  return app;
}
