import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, badRequest, forbidden, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { assertCanView, visibleEmployeeIds } from '../lib/scope';
import { audit } from '../lib/audit';

/**
 * Simplified local-disk storage for development. Files are stored under UPLOAD_DIR with random names
 * and are only served through an authenticated, authorization-checked endpoint.
 * NOT production-grade storage (no encryption at rest, no virus scanning).
 */
const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => (ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(badRequest('Only PDF, PNG, JPG, TXT or DOCX files are allowed'))),
});

const r = Router();
const include = { employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } } };

r.get('/', ah(async (req, res) => {
  const ids = await visibleEmployeeIds(req);
  const where: Record<string, unknown> = {};
  if (ids) where.employeeId = { in: ids };
  if (req.query.employeeId) { await assertCanView(req, String(req.query.employeeId)); where.employeeId = String(req.query.employeeId); }
  if (req.query.type) where.type = String(req.query.type);
  if (req.query.status) where.status = String(req.query.status);
  res.json(await prisma.employeeDocument.findMany({ where, include, orderBy: { uploadedAt: 'desc' } }));
}));

const meta = z.object({
  title: z.string().trim().min(2).max(120),
  type: z.enum(['ID_PROOF', 'CONTRACT', 'CERTIFICATE', 'OFFER_LETTER', 'OTHER']),
  employeeId: z.string().optional(),
});

r.post('/', upload.single('file'), ah(async (req, res) => {
  const b = meta.parse(req.body);
  const employeeId = b.employeeId || req.user!.employeeId;
  if (!employeeId) throw badRequest('employeeId is required');
  if (employeeId !== req.user!.employeeId && !['HR', 'ADMIN'].includes(req.user!.role)) throw forbidden('You can only upload your own documents');
  const f = req.file;
  const doc = await prisma.employeeDocument.create({
    data: { title: b.title, type: b.type, employeeId, fileName: f?.originalname, storedName: f?.filename, mimeType: f?.mimetype, size: f?.size },
    include,
  });
  await audit(req.user!.id, 'DOCUMENT_UPLOADED', 'EmployeeDocument', doc.id, `Uploaded "${doc.title}" for ${doc.employee.employeeCode}`);
  res.status(201).json(doc);
}));

r.get('/:id/download', ah(async (req, res) => {
  const doc = await prisma.employeeDocument.findUnique({ where: { id: req.params.id } });
  if (!doc) throw notFound('Document not found');
  await assertCanView(req, doc.employeeId);
  if (!doc.storedName) throw notFound('No file attached to this document (metadata-only record)');
  const p = path.join(uploadDir, path.basename(doc.storedName));
  if (!fs.existsSync(p)) throw notFound('File missing from storage');
  res.download(p, doc.fileName ?? doc.storedName);
}));

r.patch('/:id/status', requireRole('HR'), ah(async (req, res) => {
  const { status } = z.object({ status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']) }).parse(req.body);
  const doc = await prisma.employeeDocument.update({ where: { id: req.params.id }, data: { status }, include });
  await audit(req.user!.id, 'DOCUMENT_STATUS_CHANGED', 'EmployeeDocument', doc.id, `"${doc.title}" marked ${status}`);
  res.json(doc);
}));

r.delete('/:id', requireRole('HR'), ah(async (req, res) => {
  const doc = await prisma.employeeDocument.delete({ where: { id: req.params.id } });
  if (doc.storedName) fs.rm(path.join(uploadDir, path.basename(doc.storedName)), () => undefined);
  await audit(req.user!.id, 'DOCUMENT_DELETED', 'EmployeeDocument', doc.id, `Deleted "${doc.title}"`);
  res.json({ ok: true });
}));

export default r;
