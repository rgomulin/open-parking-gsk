import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { SECURITY_TICKET_CATEGORIES } from '@gsk/shared';
import type {
  AdQueryDto,
  AdView,
  TicketQueryDto,
  TicketView,
  UpdateTicketDto,
  VehicleAlertQueryDto,
  VehicleAlertView,
} from '@gsk/shared';
import type { RequestUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { GovernanceStorageService } from '../storage/storage.service';

@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
  ) {}

  private assertTicketScope(ticket: { category: string }, user: RequestUser): void {
    if (
      user.role === UserRole.SECURITY &&
      !(SECURITY_TICKET_CATEGORIES as readonly string[]).includes(ticket.category)
    ) {
      throw new ForbiddenException('Охрана обрабатывает только заявки по воротам и пропускам');
    }
  }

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
    const photos = await Promise.all(ticket.photoUrls.map((key) => this.storage.signedUrl(key)));
    return {
      ...ticket,
      category: ticket.category as TicketView['category'],
      photoKeys: ticket.photoUrls,
      photoUrls: photos.filter((url): url is string => url !== null),
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
    };
  }

  async tickets(query: TicketQueryDto, user: RequestUser): Promise<TicketView[]> {
    const scope: Prisma.TicketWhereInput = {};
    if (query.status) scope.status = query.status;
    if (query.category) scope.category = query.category;
    if (user.role === UserRole.SECURITY) {
      scope.category = { in: [...SECURITY_TICKET_CATEGORIES] };
      // Если охранник уточнил категорию, оставляем только разрешённую.
      if (query.category && !(SECURITY_TICKET_CATEGORIES as readonly string[]).includes(query.category)) {
        return [];
      }
    }
    const tickets = await this.prisma.ticket.findMany({
      where: scope,
      include: {
        user: { select: { fullName: true } },
        spot: { select: { number: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return Promise.all(tickets.map((ticket) => this.ticketView(ticket)));
  }

  async updateTicket(id: string, dto: UpdateTicketDto, user: RequestUser): Promise<TicketView> {
    const existing = await this.prisma.ticket.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Заявка не найдена');
    this.assertTicketScope(existing, user);
    if (user.role === UserRole.SECURITY && dto.status === 'RESOLVED') {
      // Охрана может подтвердить работу по своей категории, но не закрывать заявку целиком.
      throw new ForbiddenException('Закрывать заявки может правление');
    }

    const statusChanged = existing.status !== dto.status;
    const ticket = await this.prisma.ticket.update({
      where: { id },
      data: {
        status: dto.status,
        adminComment: dto.adminComment === undefined ? existing.adminComment : dto.adminComment,
      },
      include: {
        user: { select: { fullName: true } },
        spot: { select: { number: true } },
      },
    });

    if (statusChanged) {
      await this.notifyAuthor(existing.userId, dto.status, dto.adminComment);
    }
    return this.ticketView(ticket);
  }

  /** Уведомление автору заявки при смене статуса (учёт NotificationPreference). */
  private async notifyAuthor(
    userId: string,
    status: string,
    comment: string | null | undefined,
  ): Promise<void> {
    const pref = await this.prisma.notificationPreference.findUnique({ where: { userId } });
    if (!pref?.notifyTickets || !pref.channelInApp) return;
    const labels: Record<string, string> = {
      NEW: 'новая',
      IN_PROGRESS: 'в работе',
      RESOLVED: 'выполнена',
      REJECTED: 'отклонена',
    };
    await this.prisma.notification.create({
      data: {
        userId,
        type: 'TICKET',
        title: 'Статус вашей заявки изменился',
        body: `Заявка ${labels[status] ?? status}.${comment ? ` Комментарий: ${comment}` : ''}`,
        link: '/tickets',
      },
    });
  }

  async ads(query: AdQueryDto): Promise<AdView[]> {
    const ads = await this.prisma.classifiedAd.findMany({
      where: query.category ? { category: query.category } : {},
      include: { user: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return ads.map((ad) => ({ ...ad, createdAt: ad.createdAt.toISOString() })) as AdView[];
  }

  async hideAd(id: string): Promise<AdView> {
    const ad = await this.prisma.classifiedAd.update({
      where: { id },
      data: { isActive: false },
      include: { user: { select: { fullName: true } } },
    });
    return { ...ad, createdAt: ad.createdAt.toISOString() } as AdView;
  }

  async deleteAd(id: string): Promise<{ deleted: boolean }> {
    await this.prisma.classifiedAd.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Журнал обращений «Мешает выехать» для руководства паркинга.
   * Данные доступны только ADMIN/CHAIRMAN/BOARD_MEMBER: инициатору поиска они не
   * отдаются (152-ФЗ), но для разбора конфликтов администрация видит отправителя,
   * владельца и точный текст отправленного уведомления.
   */
  async vehicleAlerts(query: VehicleAlertQueryDto): Promise<VehicleAlertView[]> {
    const alerts = await this.prisma.vehicleBlockAlert.findMany({
      where: query.reason ? { reason: query.reason } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const userIds = [
      ...new Set([...alerts.map((alert) => alert.fromUserId), ...alerts.map((alert) => alert.toUserId)]),
    ];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true, phone: true },
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    const person = (id: string) => ({
      fullName: byId.get(id)?.fullName ?? 'Неизвестный пользователь',
      phone: byId.get(id)?.phone ?? null,
    });
    return alerts.map((alert) => ({
      id: alert.id,
      plateNumber: alert.plateNumber,
      reason: alert.reason as VehicleAlertView['reason'],
      message: alert.message,
      replyRequested: alert.replyRequested,
      senderName: alert.senderName,
      senderPhone: alert.senderPhone,
      fromUser: person(alert.fromUserId),
      toUser: person(alert.toUserId),
      notificationBody: alert.notificationBody,
      createdAt: alert.createdAt.toISOString(),
    }));
  }
}
