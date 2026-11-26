import { Controller, Get } from '@nestjs/common';
import { FINANCE_ROLES, UserRole } from '@gsk/shared';
import type { AdminInvoiceRow, AdminInvoiceSummary } from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** Разделы панели управления, доступные правлению ( без финансов и настроек ). */
@Controller('admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  // Чтение/модерация доверенностей и документов ГСК вынесено в ProxiesModule
  // и DocumentsModule (Спринт 4), чтобы не дублировать маршруты admin/*.

  /** Платежи и начисления — только администратор и бухгалтер. */
  @Get('invoices')
  @Roles(...FINANCE_ROLES)
  async invoices(): Promise<AdminInvoiceRow[]> {
    const invoices = await this.prisma.invoice.findMany({
      include: {
        spot: { select: { number: true, owner: { select: { fullName: true } } } },
      },
      orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return invoices.map((invoice) => ({
      id: invoice.id,
      period: invoice.period,
      spotNumber: invoice.spot.number,
      ownerName: invoice.spot.owner.fullName,
      baseFeeKopecks: invoice.baseFeeKopecks,
      electricityKopecks: invoice.electricityKopecks,
      targetFeeKopecks: invoice.targetFeeKopecks,
      totalKopecks: invoice.totalKopecks,
      status: invoice.status as AdminInvoiceRow['status'],
      paidAt: invoice.paidAt?.toISOString() ?? null,
      purposeText: invoice.purposeText,
    }));
  }

  @Get('invoices/summary')
  @Roles(...FINANCE_ROLES)
  async invoiceSummary(): Promise<AdminInvoiceSummary> {
    const invoices = await this.prisma.invoice.findMany({
      select: { totalKopecks: true, status: true },
    });
    const paid = invoices.filter((invoice) => invoice.status === 'PAID');
    const totalKopecks = invoices.reduce((sum, invoice) => sum + invoice.totalKopecks, 0);
    const paidKopecks = paid.reduce((sum, invoice) => sum + invoice.totalKopecks, 0);
    return {
      totalKopecks,
      paidKopecks,
      unpaidKopecks: totalKopecks - paidKopecks,
      count: invoices.length,
      paidCount: paid.length,
      unpaidCount: invoices.length - paid.length,
    };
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
