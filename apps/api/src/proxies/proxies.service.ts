import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, VoteAuditAction } from '@prisma/client';
import {
  GOVERNANCE_MANAGER_ROLES,
  NotificationType,
  calcVoteWeight,
  isSpotEligible,
} from '@gsk/shared';
import type {
  CreateProxyDto,
  GuestVoteDto,
  PortalProxyList,
  ProxyDocumentView,
  ProxyRejectDto,
  ProxyVoteAccess,
  ProxyVoteResult,
} from '@gsk/shared';
import { randomBytes } from 'node:crypto';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { GovernanceStorageService } from '../storage/storage.service';

export const PROXY_VOTE_LINK_PREFIX = '/proxy-vote/';

type ProxyRecord = {
  id: string;
  principalId: string;
  agentFullName: string;
  token: string;
  fileUrl: string;
  validUntil: Date;
  isApproved: boolean;
  isRevoked: boolean;
  rejectionReason: string | null;
  accessCount: number;
  firstAccessedAt: Date | null;
  lastAccessedAt: Date | null;
  lastAccessIp: string | null;
  createdAt: Date;
  principal: {
    fullName: string;
    isMember: boolean;
    isOwnerNonMember: boolean;
    spots: Array<{ number: string }>;
  };
};

@Injectable()
export class ProxiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
    private readonly notifications: NotificationService,
  ) {}

  private include() {
    return {
      principal: {
        select: {
          fullName: true,
          isMember: true,
          isOwnerNonMember: true,
          spots: { select: { number: true }, orderBy: { number: 'asc' } },
        },
      },
    } as const;
  }

  private async votedIds(proxyIds: string[]): Promise<Set<string>> {
    if (proxyIds.length === 0) return new Set();
    const votes = await this.prisma.vote.findMany({
      where: { proxyId: { in: proxyIds } },
      select: { proxyId: true },
      distinct: ['proxyId'],
    });
    return new Set(votes.map((vote) => vote.proxyId).filter(Boolean) as string[]);
  }

  private async toView(proxy: ProxyRecord, voted?: Set<string>): Promise<ProxyDocumentView> {
    const hasVoted = voted?.has(proxy.id) ?? (await this.votedIds([proxy.id])).has(proxy.id);
    return {
      id: proxy.id,
      principalId: proxy.principalId,
      principalName: proxy.principal.fullName,
      spotNumbers: proxy.principal.spots.map((spot) => spot.number),
      agentFullName: proxy.agentFullName,
      token: proxy.token,
      link: `${PROXY_VOTE_LINK_PREFIX}${proxy.token}`,
      fileKey: proxy.fileUrl,
      url: await this.storage.signedUrl(proxy.fileUrl),
      validUntil: proxy.validUntil.toISOString(),
      isApproved: proxy.isApproved,
      isRevoked: proxy.isRevoked,
      rejectionReason: proxy.rejectionReason,
      accessCount: proxy.accessCount,
      firstAccessedAt: proxy.firstAccessedAt?.toISOString() ?? null,
      lastAccessedAt: proxy.lastAccessedAt?.toISOString() ?? null,
      lastAccessIp: proxy.lastAccessIp,
      hasVoted,
      createdAt: proxy.createdAt.toISOString(),
      isActive: !proxy.isRevoked && proxy.validUntil.getTime() >= Date.now(),
    };
  }

  async portalList(userId: string): Promise<PortalProxyList> {
    const proxies = await this.prisma.proxyDocument.findMany({
      where: { principalId: userId },
      include: this.include(),
      orderBy: { createdAt: 'desc' },
    });
    const voted = await this.votedIds(proxies.map((proxy) => proxy.id));
    return {
      items: await Promise.all(proxies.map((proxy) => this.toView(proxy, voted))),
    };
  }

  /** Выдача доверенности внешнему представителю: аккаунт ему не нужен. */
  async create(
    userId: string,
    dto: CreateProxyDto,
    file: Express.Multer.File,
  ): Promise<ProxyDocumentView> {
    const principal = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { spots: { select: { id: true } } },
    });
    if (!principal || (!principal.isMember && !principal.isOwnerNonMember)) {
      throw new ForbiddenException('Доверенность может выдать только член ГСК или собственник');
    }
    if (principal.spots.length === 0) {
      throw new BadRequestException('У вас должно быть хотя бы одно машино-место');
    }
    if (dto.validUntil.getTime() <= Date.now()) {
      throw new BadRequestException('Срок действия доверенности должен быть в будущем');
    }

    const stored = await this.storage.put('proxies', userId, file);
    const proxy = await this.prisma.proxyDocument.create({
      data: {
        principalId: userId,
        agentFullName: dto.agentFullName,
        token: randomBytes(32).toString('hex'),
        fileUrl: stored.key,
        validUntil: dto.validUntil,
        isApproved: false,
      },
      include: this.include(),
    });

    await this.notifyBoard(proxy.agentFullName, principal.fullName);
    return this.toView(proxy);
  }

  private async notifyBoard(agentFullName: string, principalName: string): Promise<void> {
    const board = await this.prisma.user.findMany({
      where: { role: { in: GOVERNANCE_MANAGER_ROLES }, isActive: true },
      select: { id: true },
    });
    for (const user of board) {
      await this.notifications.notify({
        userId: user.id,
        type: NotificationType.PROXY,
        title: 'Новая доверенность на проверку',
        body: `${principalName} выдал доверенность представителю ${agentFullName}. Проверьте скан.`,
        link: '/admin/proxies',
      });
    }
  }

  /** Отзыв доверенности собственником: ссылка перестаёт работать сразу. */
  async revoke(id: string, userId: string): Promise<ProxyDocumentView> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    if (proxy.principalId !== userId) {
      throw new ForbiddenException('Отозвать доверенность может только доверитель');
    }
    const updated = await this.prisma.proxyDocument.update({
      where: { id },
      data: { isRevoked: true },
      include: this.include(),
    });
    return this.toView(updated);
  }

  async adminList(): Promise<ProxyDocumentView[]> {
    const proxies = await this.prisma.proxyDocument.findMany({
      include: this.include(),
      orderBy: { createdAt: 'desc' },
    });
    const voted = await this.votedIds(proxies.map((proxy) => proxy.id));
    return Promise.all(proxies.map((proxy) => this.toView(proxy, voted)));
  }

  async approve(id: string): Promise<ProxyDocumentView> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    const updated = await this.prisma.proxyDocument.update({
      where: { id },
      data: { isApproved: true, rejectionReason: null, rejectedAt: null },
      include: this.include(),
    });
    return this.toView(updated);
  }

  /** Аннулирование доверенности правлением. */
  async revokeByAdmin(id: string): Promise<ProxyDocumentView> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    const updated = await this.prisma.proxyDocument.update({
      where: { id },
      data: { isRevoked: true },
      include: this.include(),
    });
    return this.toView(updated);
  }

  async reject(id: string, dto: ProxyRejectDto): Promise<ProxyDocumentView> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    const updated = await this.prisma.proxyDocument.update({
      where: { id },
      data: {
        isApproved: false,
        rejectionReason: dto.reason,
        rejectedAt: new Date(),
      },
      include: this.include(),
    });
    return this.toView(updated);
  }

  async deleteAdmin(id: string): Promise<{ id: string }> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    await this.prisma.vote.updateMany({ where: { proxyId: id }, data: { proxyId: null } });
    await this.prisma.proxyDocument.delete({ where: { id } });
    await this.storage.remove(proxy.fileUrl);
    return { id };
  }

  async signedUrl(id: string, userId?: string): Promise<{ url: string | null }> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    if (userId && proxy.principalId !== userId) {
      throw new ForbiddenException('Скан доверенности доступен только доверителю');
    }
    return { url: await this.storage.signedUrl(proxy.fileUrl) };
  }

  private async requireValidProxy(token: string): Promise<ProxyRecord> {
    const proxy = await this.prisma.proxyDocument.findUnique({
      where: { token },
      include: this.include(),
    });
    if (!proxy || proxy.isRevoked) throw new NotFoundException('Ссылка недействительна или отозвана');
    if (proxy.validUntil.getTime() < Date.now()) {
      throw new BadRequestException('Срок действия доверенности истёк');
    }
    return proxy;
  }

  /** Публичный доступ по токену: только безопасные данные для голосования. */
  async getByToken(token: string, ip?: string): Promise<ProxyVoteAccess> {
    const proxy = await this.requireValidProxy(token);
    const now = new Date();
    await this.prisma.proxyDocument.update({
      where: { id: proxy.id },
      data: {
        accessCount: { increment: 1 },
        firstAccessedAt: proxy.firstAccessedAt ?? now,
        lastAccessedAt: now,
        lastAccessIp: ip ?? null,
      },
    });

    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const mode = (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA';
    const ownerFlags = {
      isMember: proxy.principal.isMember,
      isOwnerNonMember: proxy.principal.isOwnerNonMember,
      isStaff: false,
    };
    const spots = await this.prisma.parkingSpot.findMany({
      where: { ownerId: proxy.principalId },
      orderBy: { number: 'asc' },
    });
    const polls = await this.prisma.poll.findMany({
      where: {
        status: 'ACTIVE',
        startsAt: { lte: now },
        endsAt: { gte: now },
      },
      include: { questions: { orderBy: { order: 'asc' }, include: { options: true } } },
      orderBy: { startsAt: 'desc' },
    });
    const votedRows = await this.prisma.vote.findMany({
      where: { proxyId: proxy.id, pollId: { in: polls.map((poll) => poll.id) } },
      select: { pollId: true, questionId: true, spotId: true },
    });

    return {
      principalName: proxy.principal.fullName,
      spots: spots.map((spot) => ({
        spotId: spot.id,
        number: spot.number,
        areaSqm: spot.areaSqm.toNumber(),
        weight: calcVoteWeight(mode, spot.areaSqm.toNumber(), 1),
      })),
      polls: polls
        .filter((poll) => {
          const eligible = spots.filter((spot) =>
            isSpotEligible(ownerFlags, poll.voterScope),
          );
          return eligible.length > 0;
        })
        .map((poll) => ({
          id: poll.id,
          title: poll.title,
          description: poll.description,
          voterScope: poll.voterScope,
          status: poll.status,
          startsAt: poll.startsAt.toISOString(),
          endsAt: poll.endsAt.toISOString(),
          quorumPercent: Number(poll.quorumPercent),
          questions: poll.questions.map((question) => ({
            id: question.id,
            text: question.text,
            options: question.options.map((option) => ({ id: option.id, text: option.text })),
          })),
          voted: votedRows
            .filter((vote) => vote.pollId === poll.id)
            .map((vote) => ({ questionId: vote.questionId, spotId: vote.spotId })),
        })),
    };
  }

  /** Голос внешнего представителя: voterId = null, ownerId = доверитель. */
  async voteByToken(
    token: string,
    pollId: string,
    dto: GuestVoteDto,
    ip?: string,
  ): Promise<ProxyVoteResult> {
    const proxy = await this.requireValidProxy(token);
    const now = new Date();
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { questions: { include: { options: true } } },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status !== 'ACTIVE' || poll.startsAt.getTime() > now.getTime() || poll.endsAt.getTime() < now.getTime()) {
      throw new BadRequestException('Голосование сейчас не проводится');
    }
    const ownerFlags = {
      isMember: proxy.principal.isMember,
      isOwnerNonMember: proxy.principal.isOwnerNonMember,
      isStaff: false,
    };
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const mode = (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA';
    const spots = await this.prisma.parkingSpot.findMany({
      where: { ownerId: proxy.principalId },
    });

    try {
      await this.prisma.$transaction(async (tx) => {
        for (const answer of dto.answers) {
          const spot = spots.find((item) => item.id === answer.spotId);
          if (!spot || !isSpotEligible(ownerFlags, poll.voterScope)) {
            throw new ForbiddenException('Это место не допущено к собранию');
          }
          const question = poll.questions.find((item) => item.id === answer.questionId);
          if (!question || !question.options.some((option) => option.id === answer.optionId)) {
            throw new BadRequestException('Вопрос или вариант ответа не найден');
          }
          const existing = await tx.vote.findUnique({
            where: { questionId_spotId: { questionId: question.id, spotId: spot.id } },
          });
          if (existing) {
            throw new ConflictException(
              existing.proxyId
                ? 'Представитель уже проголосовал за это место по данному вопросу'
                : 'Голос по данному месту уже подан собственником',
            );
          }
          const weight = calcVoteWeight(mode, spot.areaSqm.toNumber(), 1);
          await tx.vote.create({
            data: {
              pollId,
              questionId: question.id,
              optionId: answer.optionId,
              spotId: spot.id,
              ownerId: proxy.principalId,
              voterId: null,
              proxyId: proxy.id,
              weightSnapshot: new Prisma.Decimal(weight),
              ipAddress: ip ?? null,
            },
          });
          await tx.voteAuditLog.create({
            data: {
              pollId,
              userId: null,
              action: VoteAuditAction.VOTE_CAST,
              detail: `Голос внешнего представителя ${proxy.agentFullName}, вес ${weight.toFixed(2)}`,
              ipAddress: ip ?? null,
            },
          });
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Голос по одному из вопросов уже подан');
      }
      throw error;
    }

    return {
      count: dto.answers.length,
      message: 'Голос представителя учтён. Скан доверенности проверяется правлением.',
    };
  }
}
