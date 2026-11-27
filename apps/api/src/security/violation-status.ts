import type { PrismaService } from '../prisma/prisma.service';

/** Владелец нарушения: владелец места или владелец авто по каноническому номеру. */
export async function findOwnerIdForViolation(
  prisma: PrismaService,
  target: { spotOwnerId: string | null; plateNumber: string | null },
): Promise<string | null> {
  if (target.spotOwnerId) return target.spotOwnerId;
  if (!target.plateNumber) return null;
  const vehicle = await prisma.vehicle.findFirst({
    where: { plateNumber: target.plateNumber },
    select: { userId: true },
  });
  return vehicle?.userId ?? null;
}

/**
 * Ленивый перевод просроченных предупреждений в BLOCKED — без Cron.
 * Вызывается при каждом чтении журналов и баннера пайщика, поэтому статус
 * всегда актуален в момент запроса. BLOCKED не означает штраф: это только
 * пометка о приостановке автоматического проезда до устранения.
 */
export async function expireOverdueViolations(prisma: PrismaService): Promise<void> {
  const overdue = await prisma.violation.findMany({
    where: { status: 'WARNING_ACTIVE', deadlineAt: { lt: new Date() } },
    select: {
      id: true,
      description: true,
      deadlineAt: true,
      spot: { select: { ownerId: true } },
      plateNumber: true,
    },
  });
  if (overdue.length === 0) return;

  const updated = await prisma.violation.updateMany({
    where: { id: { in: overdue.map((item) => item.id) }, status: 'WARNING_ACTIVE' },
    data: { status: 'BLOCKED' },
  });
  if (updated.count === 0) return;

  for (const violation of overdue) {
    const ownerId = await findOwnerIdForViolation(prisma, {
      spotOwnerId: violation.spot?.ownerId ?? null,
      plateNumber: violation.plateNumber,
    });
    if (!ownerId) continue;
    const pref = await prisma.notificationPreference.findUnique({ where: { userId: ownerId } });
    if (!pref?.notifyViolations || !pref.channelInApp) continue;
    await prisma.notification.create({
      data: {
        userId: ownerId,
        type: 'VIOLATION',
        title: 'Срок устранения нарушения истёк',
        body: `Проезд может быть приостановлен до устранения: ${violation.description}`,
        link: '/violations',
      },
    });
  }
}
