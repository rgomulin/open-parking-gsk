import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateProxyDto,
  PortalProxyList,
  ProxyCandidateQueryDto,
  ProxyDocumentView,
  ProxyRejectDto,
} from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';
import { GovernanceStorageService } from '../storage/storage.service';

type ProxyWithUsers = {
  id: string;
  principalId: string;
  agentId: string;
  fileUrl: string;
  validUntil: Date;
  isApproved: boolean;
  rejectionReason: string | null;
  createdAt: Date;
  principal: { fullName: string; isMember: boolean; isOwnerNonMember: boolean };
  agent: { fullName: string };
};

@Injectable()
export class ProxiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: GovernanceStorageService,
  ) {}

  private async toView(proxy: ProxyWithUsers): Promise<ProxyDocumentView> {
    const isActive = proxy.isApproved && proxy.validUntil.getTime() >= Date.now();
    return {
      id: proxy.id,
      principalId: proxy.principalId,
      principalName: proxy.principal.fullName,
      principalIsMember: proxy.principal.isMember,
      principalIsOwnerNonMember: proxy.principal.isOwnerNonMember,
      agentId: proxy.agentId,
      agentName: proxy.agent.fullName,
      fileKey: proxy.fileUrl,
      url: await this.storage.signedUrl(proxy.fileUrl),
      validUntil: proxy.validUntil.toISOString(),
      isApproved: proxy.isApproved,
      rejectionReason: proxy.rejectionReason,
      createdAt: proxy.createdAt.toISOString(),
      isActive,
    };
  }

  private include() {
    return {
      principal: {
        select: { fullName: true, isMember: true, isOwnerNonMember: true },
      },
      agent: { select: { fullName: true } },
    } as const;
  }

  async portalList(userId: string, query: ProxyCandidateQueryDto): Promise<PortalProxyList> {
    const [given, received, candidates] = await Promise.all([
      this.prisma.proxyDocument.findMany({
        where: { principalId: userId },
        include: this.include(),
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.proxyDocument.findMany({
        where: { agentId: userId },
        include: this.include(),
        orderBy: { createdAt: 'desc' },
      }),
      this.candidates(userId, query.phone),
    ]);
    return {
      given: await Promise.all(given.map((proxy) => this.toView(proxy))),
      received: await Promise.all(received.map((proxy) => this.toView(proxy))),
      candidates,
    };
  }

  /** Поиск представителя по телефону или имени; исключаем самого пользователя. */
  private async candidates(userId: string, phone?: string) {
    const normalized = phone ? phone.replace(/\D/g, '') : '';
    const search = phone?.trim().toLowerCase() ?? '';
    const users = await this.prisma.user.findMany({
      where: { isActive: true, id: { not: userId } },
      select: {
        id: true,
        fullName: true,
        phone: true,
        isMember: true,
        isOwnerNonMember: true,
        isStaff: true,
      },
      orderBy: { fullName: 'asc' },
      take: 100,
    });
    const matched = users.filter((user) => {
      if (!search) return true;
      return (
        (user.phone ?? '').replace(/\D/g, '').includes(normalized) ||
        user.fullName.toLowerCase().includes(search)
      );
    });
    return matched.slice(0, 30);
  }

  async create(
    userId: string,
    dto: CreateProxyDto,
    file: Express.Multer.File,
  ): Promise<ProxyDocumentView> {
    const agent = await this.prisma.user.findUnique({ where: { id: dto.agentId } });
    if (!agent || !agent.isActive) throw new NotFoundException('Представитель не найден');
    if (agent.id === userId) throw new BadRequestException('Нельзя выдать доверенность самому себе');
    if (dto.validUntil.getTime() <= Date.now()) {
      throw new BadRequestException('Срок действия доверенности должен быть в будущем');
    }
    const stored = await this.storage.put('proxies', userId, file);
    const proxy = await this.prisma.proxyDocument.create({
      data: {
        principalId: userId,
        agentId: dto.agentId,
        fileUrl: stored.key,
        validUntil: dto.validUntil,
        isApproved: false,
      },
      include: this.include(),
    });
    return this.toView(proxy);
  }

  /** Доверитель может отозвать свою доверенность (в том числе подтверждённую). */
  async revoke(id: string, userId: string): Promise<{ id: string }> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    if (proxy.principalId !== userId) {
      throw new ForbiddenException('Отозвать доверенность может только доверитель');
    }
    await this.prisma.proxyDocument.delete({ where: { id } });
    await this.storage.remove(proxy.fileUrl);
    return { id };
  }

  async adminList(): Promise<ProxyDocumentView[]> {
    const proxies = await this.prisma.proxyDocument.findMany({
      include: this.include(),
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(proxies.map((proxy) => this.toView(proxy)));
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
    await this.prisma.proxyDocument.delete({ where: { id } });
    await this.storage.remove(proxy.fileUrl);
    return { id };
  }

  async signedUrl(id: string, userId?: string): Promise<{ url: string | null }> {
    const proxy = await this.prisma.proxyDocument.findUnique({ where: { id } });
    if (!proxy) throw new NotFoundException('Доверенность не найдена');
    if (userId && proxy.principalId !== userId && proxy.agentId !== userId) {
      throw new ForbiddenException('Скан доверенности доступен только её участникам');
    }
    return { url: await this.storage.signedUrl(proxy.fileUrl) };
  }
}
