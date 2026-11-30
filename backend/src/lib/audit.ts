import { prisma } from './prisma';
export async function audit(userId: string | undefined, action: string, entity: string, entityId: string | null, description: string) {
  await prisma.auditLog.create({ data: { userId: userId ?? null, action, entity, entityId, description } });
}
