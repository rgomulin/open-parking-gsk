import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  ApproveViolationDto,
  ConfirmViolationDto,
  CreateMaintenanceTaskDto,
  MaintenanceLogQueryDto,
  MaintenanceLogView,
  MaintenanceTaskView,
  RejectViolationDto,
  UpdateMaintenanceTaskDto,
  ViolationQueryDto,
  ViolationView,
} from '@gsk/shared';
import { NotificationType } from '@gsk/shared';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  maintenanceLogView,
  maintenanceTaskView,
  violationView,
  withCheckItemLabels,
} from '../security/security.views';
import { expireOverdueViolations, findOwnerIdForViolation } from '../security/violation-status';
import { GovernanceStorageService } from '../storage/storage.service';

/** Панель правления: чек-листы обходов и утверждение предупреждений. */
@Injectable()
export class SecurityAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
    private readonly notifications: NotificationService,
  ) {}

  // ------------------------- ЧЕК-ЛИСТЫ -------------------------------------

  async maintenanceTasks(): Promise<MaintenanceTaskView[]> {
    const tasks = await this.prisma.maintenanceTask.findMany({
      include: { items: { orderBy: { sortOrder: 'asc' } } },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
    return tasks.map(maintenanceTaskView);
  }

  /** Журнал обходов для правления: те же записи, что видит охрана, без права редактирования. */
  async maintenanceLogs(query: MaintenanceLogQueryDto): Promise<MaintenanceLogView[]> {
    const where: Prisma.MaintenanceLogWhereInput = {
      ...(query.taskId ? { taskId: query.taskId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? {
            completedAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const logs = await this.prisma.maintenanceLog.findMany({
      where,
      include: {
        task: { select: { title: true, items: true } },
        performer: { select: { fullName: true } },
      },
      orderBy: { completedAt: 'desc' },
      take: 200,
    });
    return Promise.all(
      logs.map(async (log) =>
        withCheckItemLabels(await maintenanceLogView(log, this.storage), log.task.items),
      ),
    );
  }

  async createMaintenanceTask(dto: CreateMaintenanceTaskDto): Promise<MaintenanceTaskView> {
    const task = await this.prisma.maintenanceTask.create({
      data: {
        title: dto.title,
        category: dto.category,
        schedule: dto.schedule,
        description: dto.description ?? null,
        isActive: dto.isActive ?? true,
        sortOrder: 0,
        items: {
          create: dto.items.map((item, index) => ({ label: item.label, sortOrder: index })),
        },
      },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    return maintenanceTaskView(task);
  }

  async updateMaintenanceTask(id: string, dto: UpdateMaintenanceTaskDto): Promise<MaintenanceTaskView> {
    const existing = await this.prisma.maintenanceTask.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Чек-лист не найден');
    await this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.maintenanceCheckItem.deleteMany({ where: { taskId: id } });
      }
      await tx.maintenanceTask.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.schedule !== undefined ? { schedule: dto.schedule } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.items
            ? {
                items: {
                  create: dto.items.map((item, index) => ({
                    label: item.label,
                    sortOrder: index,
                  })),
                },
              }
            : {}),
        },
      });
    });
    const task = await this.prisma.maintenanceTask.findUniqueOrThrow({
      where: { id },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    return maintenanceTaskView(task);
  }

  // ------------------------- НАРУШЕНИЯ -------------------------------------

  async violations(query: ViolationQueryDto): Promise<ViolationView[]> {
    await expireOverdueViolations(this.prisma, this.notifications);
    const violations = await this.prisma.violation.findMany({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      },
      include: {
        spot: { select: { number: true, ownerId: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return Promise.all(violations.map((item) => violationView(item, this.storage)));
  }

  private async notify(
    userId: string,
    title: string,
    body: string,
  ): Promise<void> {
    await this.notifications.notify({
      userId,
      type: NotificationType.VIOLATION,
      title,
      body,
      link: '/violations',
    });
  }

  /** Утверждение: статус WARNING_ACTIVE и обязательный срок устранения. */
  async approveViolation(
    id: string,
    approverId: string,
    dto: ApproveViolationDto,
  ): Promise<ViolationView> {
    const existing = await this.prisma.violation.findUnique({
      where: { id },
      include: { spot: { select: { ownerId: true } } },
    });
    if (!existing) throw new NotFoundException('Нарушение не найдено');
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Это нарушение уже рассмотрено');
    }
    const updated = await this.prisma.violation.update({
      where: { id },
      data: {
        status: 'WARNING_ACTIVE',
        approverId,
        deadlineAt: new Date(dto.deadlineAt),
        decisionComment: dto.comment,
      },
      include: {
        spot: { select: { number: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
    });
    const ownerId = await findOwnerIdForViolation(this.prisma, {
      spotOwnerId: existing.spot?.ownerId ?? null,
      plateNumber: existing.plateNumber,
    });
    if (ownerId) {
      await this.notify(
        ownerId,
        'Предупреждение о нарушении',
        `${existing.description} Устраните до ${new Date(dto.deadlineAt).toLocaleString('ru-RU')}. ${dto.comment}`,
      );
    }
    return violationView(updated, this.storage);
  }

  async rejectViolation(
    id: string,
    approverId: string,
    dto: RejectViolationDto,
  ): Promise<ViolationView> {
    const existing = await this.prisma.violation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Нарушение не найдено');
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('Это нарушение уже рассмотрено');
    }
    const updated = await this.prisma.violation.update({
      where: { id },
      data: {
        status: 'REJECTED',
        approverId,
        decisionComment: dto.reason,
      },
      include: {
        spot: { select: { number: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
    });
    await this.notify(existing.reporterId, 'Нарушение отклонено', dto.reason);
    return violationView(updated, this.storage);
  }

  /** Подтверждение устранения: фотоотчёт пайщика уже должен быть загружен. */
  async confirmViolation(
    id: string,
    approverId: string,
    dto: ConfirmViolationDto,
  ): Promise<ViolationView> {
    await expireOverdueViolations(this.prisma, this.notifications);
    const existing = await this.prisma.violation.findUnique({
      where: { id },
      include: { spot: { select: { ownerId: true } } },
    });
    if (!existing) throw new NotFoundException('Нарушение не найдено');
    if (existing.status !== 'WARNING_ACTIVE' && existing.status !== 'BLOCKED') {
      throw new BadRequestException('Подтверждать можно только активное предупреждение');
    }
    if (existing.resolutionPhotoUrls.length === 0) {
      throw new BadRequestException('Пайщик ещё не приложил фотоотчёт');
    }
    const updated = await this.prisma.violation.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        approverId,
        resolutionComment: dto.comment ?? existing.resolutionComment,
      },
      include: {
        spot: { select: { number: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
    });
    const ownerId = await findOwnerIdForViolation(this.prisma, {
      spotOwnerId: existing.spot?.ownerId ?? null,
      plateNumber: existing.plateNumber,
    });
    if (ownerId) {
      await this.notify(ownerId, 'Нарушение устранено', 'Правление подтвердило устранение нарушения.');
    }
    return violationView(updated, this.storage);
  }
}
