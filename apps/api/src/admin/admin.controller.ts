import { Controller, Get } from '@nestjs/common';
import { UserRole } from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** Разделы панели управления, доступные правлению ( без финансов и настроек ). */
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('proxies')
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  proxies() {
    return this.prisma.proxyDocument.findMany({
      include: {
        principal: { select: { fullName: true, isMember: true } },
        agent: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('documents')
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  documents() {
    return this.prisma.gskDocument.findMany({ orderBy: { publishedAt: 'desc' } });
  }

  @Get('meters-summary')
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  metersSummary() {
    return this.prisma.meter.findMany({
      include: {
        spot: {
          select: {
            number: true,
            owner: { select: { fullName: true } },
          },
        },
        readings: { orderBy: { period: 'desc' }, take: 1 },
      },
      orderBy: { serialNumber: 'asc' },
    });
  }
}
