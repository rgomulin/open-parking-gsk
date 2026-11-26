import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { buildPaymentQR, isGskMember, isOwner } from '@gsk/shared';
import type { CreateAdDto, CreateTicketDto, PersonFlags, PortalSummary } from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';

const TICKET_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.BOARD_MEMBER, UserRole.SECURITY];

@Injectable()
export class PortalService {
  constructor(private readonly prisma: PrismaService) {}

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

  tickets(userId: string, role: UserRole) {
    return this.prisma.ticket.findMany({
      where: TICKET_ROLES.includes(role) ? {} : { userId },
      include: {
        user: { select: { fullName: true } },
        spot: { select: { number: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createTicket(userId: string, dto: CreateTicketDto, role: UserRole) {
    if (dto.spotId && role !== UserRole.ADMIN) {
      const spot = await this.prisma.parkingSpot.findUnique({ where: { id: dto.spotId } });
      if (!spot || spot.ownerId !== userId) {
        throw new ForbiddenException('Можно указать только своё машино-место');
      }
    }
    return this.prisma.ticket.create({
      data: {
        userId,
        spotId: dto.spotId ?? null,
        category: dto.category,
        description: dto.description,
      },
    });
  }

  createAd(userId: string, dto: CreateAdDto) {
    return this.prisma.classifiedAd.create({
      data: {
        userId,
        category: dto.category,
        title: dto.title,
        description: dto.description,
        priceText: dto.priceText ?? null,
        contactInfo: dto.contactInfo,
      },
    });
  }

  ads() {
    return this.prisma.classifiedAd.findMany({
      where: { isActive: true },
      include: { user: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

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
    return { updated: result.count };
  }
}
