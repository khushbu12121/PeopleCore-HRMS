import { Request } from 'express';
export function pageParams(req: Request, defaultSize = 10) {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize ?? defaultSize), 10) || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}
export const paged = <T>(items: T[], total: number, page: number, pageSize: number) => ({
  items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)),
});
