import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  buildPaymentQR,
  isGskMember,
  isOwner,
  normalizePlateNumber,
  NotificationType,
  VEHICLE_BLOCK_REASONS,
} from '@gsk/shared';
import type {
  AdQueryDto,
  AdView,
  CreateAdDto,
  CreateTicketDto,
  CreateVehicleDto,
  NotifyBlockDto,
  NotifyBlockResult,
  PersonFlags,
  PortalSummary,
  ResolveViolationDto,
  TicketView,
  VehicleView,
} from '@gsk/shared';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { SecurityService } from '../security/security.service';
import { GovernanceStorageService } from '../storage/storage.service';

const TICKET_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.BOARD_MEMBER, UserRole.SECURITY];
const RATE_LIMIT_MS = 10 * 60 * 1000;

const blockReasonLabels: Record<string, string> = {
  BLOCK_EXIT: 'Перекрыл выезд',
  ALARM: 'Сработала сигнализация',
  WINDOW_LIGHTS: 'Открыто окно / горят фары',
  FREE_TEXT: 'Свободное обращение',
};

@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
    private readonly security: SecurityService,
    private readonly notifier: NotificationService,
  ) {}

  private spotScope(userId: string, role: UserRole): Prisma.ParkingSpotWhereInput {
    return role === UserRole.ADMIN ? {} : { ownerId: userId };
  }

  private pollScope(flags: PersonFlags): Prisma.PollWhereInput {
    // Голосование зависит от членства и владения, а не от признака STAFF:
    // сотрудник-член голосует как член, сотрудник-собственник — как собственник.
    if (!isOwner(flags)) return { id: '__none__', status: 'ACTIVE' };
    return {
      status: 'ACTIVE',
      voterScope: isGskMember(flags)
        ? { in: ['ALL_OWNERS', 'MEMBERS_ONLY'] }
        : 'ALL_OWNERS',
    };
  }

  async summary(userId: string, role: UserRole, flags: PersonFlags): Promise<PortalSummary> {
    const spots = await this.prisma.parkingSpot.findMany({ where: this.spotScope(userId, role) });
    const spotIds = spots.map((spot) => spot.id);
    const [openTickets, unpaidInvoices, activePolls, unreadNotifications, meters] =
      await Promise.all([
        this.prisma.ticket.count({
          where: TICKET_ROLES.includes(role) ? { status: { in: ['NEW', 'IN_PROGRESS'] } } : { userId },
        }),
        this.prisma.invoice.count({
          where: { spotId: { in: spotIds }, status: { in: ['UNPAID', 'OVERDUE'] } },
        }),
        this.prisma.poll.count({ where: this.pollScope(flags) }),
        this.prisma.notification.count({ where: { userId, isRead: false } }),
        this.prisma.meter.count({ where: { spotId: { in: spotIds } } }),
      ]);

    return {
      spots: spots.length,
      totalAreaSqm: spots.reduce((sum, spot) => sum + spot.areaSqm.toNumber(), 0),
      openTickets,
      unpaidInvoices,
      activePolls,
      unreadNotifications,
      meters,
    };
  }

  spots(userId: string, role: UserRole) {
    return this.prisma.parkingSpot.findMany({
      where: this.spotScope(userId, role),
      include: {
        owner: {
          select: { id: true, fullName: true, isMember: true, isOwnerNonMember: true, isStaff: true },
        },
      },
      orderBy: { number: 'asc' },
    });
  }

  /** Квитанции с QR по ГОСТ Р 56042-2014, назначение платежа зависит от isMember. */
  async invoices(userId: string, role: UserRole) {
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const invoices = await this.prisma.invoice.findMany({
      where: { spot: this.spotScope(userId, role) },
      include: {
        spot: {
          select: {
            number: true,
            owner: {
              select: {
                id: true,
                fullName: true,
                isMember: true,
                isOwnerNonMember: true,
                isStaff: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return invoices.map((invoice) => {
      const qrString = settings
        ? buildPaymentQR(
            {
              name: settings.gskName,
              inn: settings.inn,
              kpp: settings.kpp,
              bankName: settings.bankName,
              bik: settings.bik,
              corrAccount: settings.corrAccount,
              account: settings.bankAccount,
            },
            {
              fullName: invoice.spot.owner.fullName,
              purpose: invoice.purposeText,
              amountKopecks: invoice.totalKopecks,
            },
          )
        : null;
      return {
        ...invoice,
        qrString,
        purposeText: invoice.purposeText,
      };
    });
  }

  async polls(flags: PersonFlags, userId: string) {
    const polls = await this.prisma.poll.findMany({
      where: this.pollScope(flags),
      include: {
        questions: { orderBy: { order: 'asc' }, include: { options: true } },
        _count: { select: { votes: true } },
        votes: {
          where: { OR: [{ voterId: userId }, { ownerId: userId }] },
          select: { id: true },
        },
      },
      orderBy: { endsAt: 'asc' },
    });
    return polls.map(({ votes: ownVotes, ...poll }) => ({
      ...poll,
      hasVoted: ownVotes.length > 0,
    }));
  }

  // ----------------------------- ЗАЯВКИ -----------------------------------

  private async ticketView(ticket: {
    id: string;
    userId: string;
    category: string;
    description: string;
    status: TicketView['status'];
    adminComment: string | null;
    photoUrls: string[];
    spotId: string | null;
    spot: { number: string } | null;
    user: { fullName: string };
    createdAt: Date;
    updatedAt: Date;
  }): Promise<TicketView> {
    const photoUrls = await Promise.all(
      ticket.photoUrls.map((key) => this.storage.signedUrl(key)),
    );
    return {
      ...ticket,
      category: ticket.category as TicketView['category'],
      photoKeys: ticket.photoUrls,
      photoUrls: photoUrls.filter((url): url is string => url !== null),
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
    };
  }

  /** В личном кабинете пользователь видит только свои заявки. */
  async tickets(userId: string): Promise<TicketView[]> {
    const tickets = await this.prisma.ticket.findMany({
      where: { userId },
      include: {
        user: { select: { fullName: true } },
        spot: { select: { number: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return Promise.all(tickets.map((ticket) => this.ticketView(ticket)));
  }

  /** Multipart: до 3 фото в локальный MinIO; ключи затем передаются в createTicket. */
  async uploadTicketPhotos(userId: string, files: Express.Multer.File[]): Promise<string[]> {
    if (files.length === 0) throw new ForbiddenException('Выберите фото');
    if (files.length > 3) throw new ForbiddenException('Можно приложить не более 3 фотографий');
    const keys: string[] = [];
    for (const file of files) {
      const uploaded = await this.storage.put('tickets', userId, file);
      keys.push(uploaded.key);
    }
    return keys;
  }

  async createTicket(userId: string, dto: CreateTicketDto, role: UserRole): Promise<TicketView> {
    if (dto.spotId && role !== UserRole.ADMIN) {
      const spot = await this.prisma.parkingSpot.findUnique({ where: { id: dto.spotId } });
      if (!spot || spot.ownerId !== userId) {
        throw new ForbiddenException('Можно указать только своё машино-место');
      }
    }
    // Ключ формируется бэкендом как tickets/<userId>/… — не даём привязать чужое фото.
    const photoKeys = dto.photoKeys ?? [];
    if (photoKeys.some((key) => !key.startsWith(`tickets/${userId}/`))) {
      throw new ForbiddenException('Нельзя прикрепить фото другого пользователя');
    }
    const ticket = await this.prisma.ticket.create({
      data: {
        userId,
        spotId: dto.spotId ?? null,
        category: dto.category,
        description: dto.description,
        photoUrls: photoKeys,
      },
      include: {
        user: { select: { fullName: true } },
        spot: { select: { number: true } },
      },
    });
    return this.ticketView(ticket);
  }

  // --------------------------- ОБЪЯВЛЕНИЯ ---------------------------------

  private async assertOwner(userId: string, flags: PersonFlags): Promise<void> {
    if (isOwner(flags)) return;
    // Бухгалтер-собственник участвует в кабинете пайщика; сотрудник без мест — нет.
    const spots = await this.prisma.parkingSpot.count({ where: { ownerId: userId } });
    if (spots === 0) {
      throw new ForbiddenException('Доступно пайщикам и собственникам машино-мест');
    }
  }

  async ads(userId: string, flags: PersonFlags, query: AdQueryDto): Promise<AdView[]> {
    // Активные объявления соседей + свои снятые с публикации — для управления.
    const ads = await this.prisma.classifiedAd.findMany({
      where: {
        ...(query.category ? { category: query.category } : {}),
        OR: [{ isActive: true }, { userId }],
      },
      include: { user: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return ads.map((ad) => ({ ...ad, createdAt: ad.createdAt.toISOString() })) as AdView[];
  }

  async createAd(userId: string, dto: CreateAdDto, flags: PersonFlags): Promise<AdView> {
    await this.assertOwner(userId, flags);
    const ad = await this.prisma.classifiedAd.create({
      data: {
        userId,
        category: dto.category,
        title: dto.title,
        description: dto.description,
        priceText: dto.priceText ?? null,
        contactInfo: dto.contactInfo,
      },
      include: { user: { select: { fullName: true } } },
    });
    return { ...ad, createdAt: ad.createdAt.toISOString() } as AdView;
  }

  async setAdActive(userId: string, id: string, isActive: boolean): Promise<AdView> {
    const existing = await this.prisma.classifiedAd.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('Объявление не найдено');
    }
    const ad = await this.prisma.classifiedAd.update({
      where: { id },
      data: { isActive },
      include: { user: { select: { fullName: true } } },
    });
    return { ...ad, createdAt: ad.createdAt.toISOString() } as AdView;
  }

  async deleteAd(userId: string, id: string): Promise<{ deleted: boolean }> {
    const result = await this.prisma.classifiedAd.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Объявление не найдено');
    return { deleted: true };
  }

  // ---------------------------- АВТОМОБИЛИ --------------------------------

  async vehicles(userId: string): Promise<VehicleView[]> {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { userId },
      orderBy: { plateNumber: 'asc' },
    });
    return vehicles.map((vehicle) => ({
      ...vehicle,
      createdAt: vehicle.createdAt.toISOString(),
    }));
  }

  async addVehicle(userId: string, dto: CreateVehicleDto): Promise<VehicleView> {
    const plateNumber = normalizePlateNumber(dto.plateNumber);
    if (plateNumber.length < 4) throw new ForbiddenException('Некорректный госномер');
    const vehicle = await this.prisma.vehicle.create({
      data: { userId, plateNumber, model: dto.model ?? null },
    });
    return { ...vehicle, createdAt: vehicle.createdAt.toISOString() };
  }

  async deleteVehicle(userId: string, id: string): Promise<{ deleted: boolean }> {
    const result = await this.prisma.vehicle.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Автомобиль не найден');
    return { deleted: true };
  }

  /**
   * «Мешает выехать»: поиск только по нормализованному номеру. На frontend уходит
   * нейтральный DTO — ФИО, телефон, email и номер места владельца не передаются.
   */
  async notifyBlock(userId: string, dto: NotifyBlockDto): Promise<NotifyBlockResult> {
    const plateNumber = normalizePlateNumber(dto.plateNumber);
    const vehicles = await this.prisma.vehicle.findMany({
      where: { plateNumber },
      select: { userId: true },
    });
    if (vehicles.length === 0) {
      return {
        found: false,
        notified: false,
        message: 'Автомобиль не найден в реестре. Обратитесь на пост охраны.',
      };
    }

    // Не более одного уведомления по одному номеру от одного пользователя за 10 минут.
    const recent = await this.prisma.vehicleBlockAlert.findFirst({
      where: {
        plateNumber,
        fromUserId: userId,
        createdAt: { gte: new Date(Date.now() - RATE_LIMIT_MS) },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) {
      return {
        found: true,
        notified: false,
        message: 'Уведомление по этому номеру уже отправлено недавно.',
      };
    }

    const ownerIds = [...new Set(vehicles.map((vehicle) => vehicle.userId))];
    const reason = VEHICLE_BLOCK_REASONS.includes(dto.reason) ? dto.reason : 'BLOCK_EXIT';
    const reasonText = blockReasonLabels[reason] ?? 'Мешает выезду';
    const message = dto.message?.trim() || null;
    const replyRequested = dto.replyRequested === true;
    const senderName = replyRequested ? dto.senderName?.trim() ?? null : null;
    const senderPhone = replyRequested ? dto.senderPhone ?? null : null;
    // Контакты отправителя попадают в уведомление только по его явному желанию.
    const contact = replyRequested && senderName && senderPhone
      ? ` Обратная связь: ${senderName}, ${senderPhone}.`
      : '';
    const notificationBody = `${reasonText}${message ? `. ${message}` : ''}. Пройдите на пост охраны или свяжитесь с правлением.${contact}`;
    let notified = 0;

    for (const ownerId of ownerIds) {
      await this.prisma.vehicleBlockAlert.create({
        data: {
          plateNumber,
          fromUserId: userId,
          toUserId: ownerId,
          reason,
          message,
          replyRequested,
          senderName,
          senderPhone,
          // Текст сохраняется даже при отключённых уведомлениях: журнал восстанавливает историю.
          notificationBody,
        },
      });
      // Точный текст (включая контакты по желанию отправителя) уходит только
      // в запись БД и в ЛК владельца; MAX/Web Push получают обезличенный смысл.
      await this.notifier.notify({
        userId: ownerId,
        type: NotificationType.VEHICLE_BLOCK,
        title: 'Срочно: проблема с вашим автомобилем',
        body: notificationBody,
        link: '/vehicles',
      });
      notified += 1;
    }

    return {
      found: true,
      notified: notified > 0,
      message: notified > 0 ? 'Владелец уведомлён.' : 'Запрос принят, уведомления отключены.',
    };
  }

  // ------------------- СПРИНТ 7: ПРЕДУПРЕЖДЕНИЯ ---------------------------

  portalViolations(userId: string) {
    return this.security.portalViolations(userId);
  }

  uploadViolationPhotos(userId: string, files: Express.Multer.File[]) {
    return this.security.uploadPortalViolationPhotos(userId, files);
  }

  resolveViolation(userId: string, id: string, dto: ResolveViolationDto) {
    return this.security.resolveViolation(userId, id, dto);
  }

  // --------------------------- УВЕДОМЛЕНИЯ --------------------------------

  notifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markNotificationRead(userId: string, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    if (result.count > 0) await this.notifier.emitUnread(userId);
    return { updated: result.count };
  }
}
