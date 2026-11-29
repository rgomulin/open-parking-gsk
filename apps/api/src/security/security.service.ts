import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  normalizePlateNumber,
  NotificationType,
  VIOLATION_APPROVER_ROLES,
  type CreateMaintenanceLogDto,
  type CreateViolationDto,
  type MaintenanceLogQueryDto,
  type MaintenanceLogView,
  type MaintenanceTaskView,
  type ResolveViolationDto,
  type ViolationQueryDto,
  type ViolationView,
} from '@gsk/shared';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  TICKET_PHOTO_MAX_BYTES,
  TICKET_PHOTO_MAX_COUNT,
  TICKET_PHOTO_MIME_TYPES,
  GovernanceStorageService,
} from '../storage/storage.service';
import {
  maintenanceLogView,
  maintenanceTaskView,
  portalViolationView,
  violationView,
  withCheckItemLabels,
} from './security.views';
import { expireOverdueViolations } from './violation-status';

@Injectable()
export class SecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
    private readonly notifications: NotificationService,
  ) {}

  // ------------------------- ОБХОДЫ И ППР ----------------------------------

  /** Справочник мест нужен охране, чтобы привязать нарушение к машино-месту. */
  async spots(): Promise<Array<{ id: string; number: string }>> {
    return this.prisma.parkingSpot.findMany({
      select: { id: true, number: true },
      orderBy: { number: 'asc' },
    });
  }

  async maintenanceTasks(): Promise<MaintenanceTaskView[]> {
    const tasks = await this.prisma.maintenanceTask.findMany({
      where: { isActive: true },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
    return tasks.map(maintenanceTaskView);
  }

  async maintenanceLogs(query: MaintenanceLogQueryDto): Promise<MaintenanceLogView[]> {
    const where: Prisma.MaintenanceLogWhereInput = {};
    if (query.taskId) where.taskId = query.taskId;
    if (query.status) where.status = query.status;
    if (query.from || query.to) {
      where.completedAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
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
        withCheckItemLabels(
          await maintenanceLogView(log, this.storage),
          log.task.items,
        ),
      ),
    );
  }

  /** Multipart: до 3 фото обхода; ключи затем передаются в POST /security/maintenance/logs. */
  async uploadMaintenancePhotos(userId: string, files: Express.Multer.File[]): Promise<string[]> {
    return this.uploadPhotos('maintenance', userId, files);
  }

  async createMaintenanceLog(
    userId: string,
    dto: CreateMaintenanceLogDto,
  ): Promise<MaintenanceLogView> {
    const task = await this.prisma.maintenanceTask.findUnique({
      where: { id: dto.taskId },
      include: { items: true },
    });
    if (!task || !task.isActive) throw new NotFoundException('Чек-лист обхода не найден');

    const itemIds = new Set(task.items.map((item) => item.id));
    if (dto.checkResults.some((result) => !itemIds.has(result.itemId))) {
      throw new BadRequestException('Результат относится к другому чек-листу');
    }
    this.assertPhotoKeys(dto.photoKeys, `maintenance/${userId}/`);

    let ticketId: string | null = null;
    if (dto.status === 'ISSUE_FOUND' && dto.createTicket) {
      // Ровно одна заявка на лог: создаём её здесь, повторный вызов(createTicket=false) не дублирует.
      const ticket = await this.prisma.ticket.create({
        data: {
          userId,
          category: 'MAINTENANCE',
          description: `Обход охраны: ${task.title}.${dto.comment ? ` ${dto.comment}` : ''}`.slice(
            0,
            2000,
          ),
          photoUrls: dto.photoKeys,
        },
      });
      ticketId = ticket.id;
    }

    const log = await this.prisma.maintenanceLog.create({
      data: {
        taskId: task.id,
        performerId: userId,
        status: dto.status,
        comment: dto.comment ?? null,
        checkResults: dto.checkResults as unknown as Prisma.InputJsonValue,
        photoKeys: dto.photoKeys,
        createdTicketId: ticketId,
      },
      include: {
        task: { select: { title: true, items: true } },
        performer: { select: { fullName: true } },
      },
    });
    return withCheckItemLabels(await maintenanceLogView(log, this.storage), task.items);
  }

  // ------------------------- НАРУШЕНИЯ -------------------------------------

  private async uploadPhotos(
    prefix: 'maintenance' | 'violations',
    userId: string,
    files: Express.Multer.File[],
  ): Promise<string[]> {
    if (!files?.length) throw new BadRequestException('Выберите фото');
    if (files.length > TICKET_PHOTO_MAX_COUNT) {
      throw new BadRequestException('Можно приложить не более 3 фотографий');
    }
    if (files.some((file) => file.size > TICKET_PHOTO_MAX_BYTES)) {
      throw new BadRequestException('Фото больше 5 МБ');
    }
    if (files.some((file) => !(TICKET_PHOTO_MIME_TYPES as readonly string[]).includes(file.mimetype))) {
      throw new BadRequestException('Можно загрузить только JPG, PNG, WebP или HEIC');
    }
    const keys: string[] = [];
    for (const file of files) {
      keys.push((await this.storage.put(prefix, userId, file)).key);
    }
    return keys;
  }

  private assertPhotoKeys(keys: string[], prefix: string): void {
    if (keys.some((key) => !key.startsWith(prefix))) {
      throw new ForbiddenException('Нельзя прикрепить фото другого пользователя');
    }
  }

  async uploadViolationPhotos(userId: string, files: Express.Multer.File[]): Promise<string[]> {
    return this.uploadPhotos('violations', userId, files);
  }

  async violations(query: ViolationQueryDto, userId: string): Promise<ViolationView[]> {
    await expireOverdueViolations(this.prisma, this.notifications);
    const violations = await this.prisma.violation.findMany({
      where: {
        reporterId: userId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
      },
      include: {
        spot: { select: { number: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return Promise.all(violations.map((item) => violationView(item, this.storage)));
  }

  async createViolation(userId: string, dto: CreateViolationDto): Promise<ViolationView> {
    if (dto.spotId) {
      const spot = await this.prisma.parkingSpot.findUnique({ where: { id: dto.spotId } });
      if (!spot) throw new NotFoundException('Машино-место не найдено');
    }
    this.assertPhotoKeys(dto.photoKeys, `violations/${userId}/`);
    const violation = await this.prisma.violation.create({
      data: {
        category: dto.category,
        spotId: dto.spotId ?? null,
        plateNumber: dto.plateNumber ? normalizePlateNumber(dto.plateNumber) : null,
        description: dto.description,
        photoUrls: dto.photoKeys,
        reporterId: userId,
        status: 'PENDING_APPROVAL',
      },
      include: {
        spot: { select: { number: true } },
        reporter: { select: { fullName: true } },
        approver: { select: { fullName: true } },
      },
    });
    // Охранник только фиксирует нарушение: решение принимает правление.
    const board = await this.prisma.user.findMany({
      where: { role: { in: [...VIOLATION_APPROVER_ROLES] }, isActive: true },
      select: { id: true },
    });
    for (const member of board) {
      await this.notifications.notify({
        userId: member.id,
        type: NotificationType.VIOLATION,
        title: 'Новое нарушение на утверждении',
        body: `${dto.description} Проверьте фото и задайте срок устранения.`,
        link: '/admin/violations',
      });
    }
    return violationView(violation, this.storage);
  }

  // ------------------------- КАБИНЕТ ПАЙЩИКА -------------------------------

  private async myViolationWhere(userId: string): Promise<Prisma.ViolationWhereInput> {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { userId },
      select: { plateNumber: true },
    });
    return {
      OR: [
        { spot: { ownerId: userId } },
        ...(vehicles.length ? [{ plateNumber: { in: vehicles.map((item) => item.plateNumber) } }] : []),
      ],
    };
  }

  async portalViolations(userId: string) {
    await expireOverdueViolations(this.prisma, this.notifications);
    const violations = await this.prisma.violation.findMany({
      where: {
        ...(await this.myViolationWhere(userId)),
        status: { in: ['WARNING_ACTIVE', 'BLOCKED', 'RESOLVED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return Promise.all(
      violations.map(async (violation) => {
        const photoUrls = await Promise.all(
          violation.photoUrls.map((key) => this.storage.signedUrl(key)),
        );
        const resolutionPhotoUrls = await Promise.all(
          violation.resolutionPhotoUrls.map((key) => this.storage.signedUrl(key)),
        );
        return portalViolationView(
          violation,
          photoUrls.filter((url): url is string => url !== null),
          resolutionPhotoUrls.filter((url): url is string => url !== null),
        );
      }),
    );
  }

  async uploadPortalViolationPhotos(userId: string, files: Express.Multer.File[]): Promise<string[]> {
    return this.uploadPhotos('violations', userId, files);
  }

  /** Фотоотчёт обязателен; после отправки правление подтверждает устранение. */
  async resolveViolation(
    userId: string,
    id: string,
    dto: ResolveViolationDto,
  ) {
    await expireOverdueViolations(this.prisma, this.notifications);
    const violation = await this.prisma.violation.findFirst({
      where: { id, ...(await this.myViolationWhere(userId)) },
    });
    if (!violation) throw new NotFoundException('Нарушение не найдено');
    if (violation.status !== 'WARNING_ACTIVE' && violation.status !== 'BLOCKED') {
      throw new BadRequestException('Это нарушение нельзя отметить как устранённое');
    }
    if (violation.resolutionPhotoUrls.length > 0) {
      throw new BadRequestException('Фотоотчёт уже отправлен и ждёт проверки правлением');
    }
    this.assertPhotoKeys(dto.photoKeys, `violations/${userId}/`);
    const updated = await this.prisma.violation.update({
      where: { id },
      data: {
        resolutionPhotoUrls: dto.photoKeys,
        resolutionComment: dto.comment ?? null,
      },
    });
    const photoUrls = await Promise.all(
      updated.photoUrls.map((key) => this.storage.signedUrl(key)),
    );
    const resolutionPhotoUrls = await Promise.all(
      updated.resolutionPhotoUrls.map((key) => this.storage.signedUrl(key)),
    );
    return portalViolationView(
      updated,
      photoUrls.filter((url): url is string => url !== null),
      resolutionPhotoUrls.filter((url): url is string => url !== null),
    );
  }
}
