import type { MaintenanceCheckItem, MaintenanceLog, MaintenanceTask, Violation } from '@prisma/client';
import type {
  MaintenanceCheckItemView,
  MaintenanceLogView,
  MaintenanceLogStatus,
  MaintenanceTaskView,
  PortalViolationView,
  ViolationView,
} from '@gsk/shared';
import type { GovernanceStorageService } from '../storage/storage.service';

type TaskWithItems = MaintenanceTask & { items: MaintenanceCheckItem[] };
type LogWithRelations = MaintenanceLog & {
  task: { title: string };
  performer: { fullName: string };
};
type ViolationWithRelations = Violation & {
  spot: { number: string } | null;
  reporter: { fullName: string } | null;
  approver: { fullName: string } | null;
};

const isLogStatus = (value: unknown): value is MaintenanceLogStatus =>
  value === 'OK' || value === 'ISSUE_FOUND';

export function maintenanceTaskView(task: TaskWithItems): MaintenanceTaskView {
  const items: MaintenanceCheckItemView[] = task.items
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({ id: item.id, label: item.label, sortOrder: item.sortOrder }));
  return {
    id: task.id,
    title: task.title,
    category: task.category as MaintenanceTaskView['category'],
    schedule: task.schedule as MaintenanceTaskView['schedule'],
    description: task.description,
    isActive: task.isActive,
    sortOrder: task.sortOrder,
    items,
  };
}

export async function maintenanceLogView(
  log: LogWithRelations,
  storage: GovernanceStorageService,
): Promise<MaintenanceLogView> {
  const raw = Array.isArray(log.checkResults) ? (log.checkResults as unknown[]) : [];
  const labels = new Map<string, string>();
  // Подписи пунктов подставляются вызывающей стороной через task.items, если доступны.
  const checkResults = raw.flatMap((entry): MaintenanceLogView['checkResults'] => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as { itemId?: unknown; status?: unknown; comment?: unknown };
    if (typeof item.itemId !== 'string' || !isLogStatus(item.status)) return [];
    return [
      {
        itemId: item.itemId,
        label: labels.get(item.itemId) ?? item.itemId,
        status: item.status,
        comment: typeof item.comment === 'string' ? item.comment : null,
      },
    ];
  });
  const urls = await Promise.all(log.photoKeys.map((key) => storage.signedUrl(key)));
  return {
    id: log.id,
    taskId: log.taskId,
    taskTitle: log.task.title,
    performerId: log.performerId,
    performerName: log.performer.fullName,
    status: log.status as MaintenanceLogStatus,
    comment: log.comment,
    checkResults,
    photoKeys: log.photoKeys,
    photoUrls: urls.filter((url): url is string => url !== null),
    createdTicketId: log.createdTicketId,
    completedAt: log.completedAt.toISOString(),
  };
}

/** Заполняет подписи пунктов чек-листа в уже собранном представлении лога. */
export function withCheckItemLabels(
  view: MaintenanceLogView,
  items: MaintenanceCheckItem[],
): MaintenanceLogView {
  const labels = new Map(items.map((item) => [item.id, item.label]));
  return {
    ...view,
    checkResults: view.checkResults.map((result) => ({
      ...result,
      label: labels.get(result.itemId) ?? result.label,
    })),
  };
}

export async function violationView(
  violation: ViolationWithRelations,
  storage: GovernanceStorageService,
): Promise<ViolationView> {
  const photoUrls = await Promise.all(violation.photoUrls.map((key) => storage.signedUrl(key)));
  const resolutionPhotoUrls = await Promise.all(
    violation.resolutionPhotoUrls.map((key) => storage.signedUrl(key)),
  );
  return {
    id: violation.id,
    category: violation.category as ViolationView['category'],
    spotId: violation.spotId,
    spotNumber: violation.spot?.number ?? null,
    plateNumber: violation.plateNumber,
    description: violation.description,
    status: violation.status as ViolationView['status'],
    photoKeys: violation.photoUrls,
    photoUrls: photoUrls.filter((url): url is string => url !== null),
    reporterId: violation.reporterId,
    reporterName: violation.reporter?.fullName ?? null,
    approverId: violation.approverId,
    approverName: violation.approver?.fullName ?? null,
    deadlineAt: violation.deadlineAt?.toISOString() ?? null,
    decisionComment: violation.decisionComment,
    resolutionComment: violation.resolutionComment,
    resolutionPhotoKeys: violation.resolutionPhotoUrls,
    resolutionPhotoUrls: resolutionPhotoUrls.filter((url): url is string => url !== null),
    isBlocked: violation.status === 'BLOCKED',
    createdAt: violation.createdAt.toISOString(),
    updatedAt: violation.updatedAt.toISOString(),
  };
}

/** Обезличенный вариант для кабинета пайщика: только его нарушение. */
export function portalViolationView(
  violation: Violation,
  photoUrls: string[],
  resolutionPhotoUrls: string[],
): PortalViolationView {
  return {
    id: violation.id,
    category: violation.category as PortalViolationView['category'],
    description: violation.description,
    status: violation.status as PortalViolationView['status'],
    deadlineAt: violation.deadlineAt?.toISOString() ?? null,
    decisionComment: violation.decisionComment,
    photoUrls,
    resolutionPhotoUrls,
    isBlocked: violation.status === 'BLOCKED',
    createdAt: violation.createdAt.toISOString(),
  };
}
