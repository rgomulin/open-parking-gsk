import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  buildInvoicePurpose,
  buildPaymentQR,
  calcElectricityKopecks,
  calcFeeKopecks,
  invoiceDueDate,
  NotificationType,
  matchStatementPayments,
  parse1cBankStatement,
} from '@gsk/shared';
import type {
  AdminInvoiceRow,
  ApplyStatementDto,
  BankRequisites,
  GenerateInvoicesDto,
  InvoiceGenerationResult,
  InvoiceStatusDto,
  PortalInvoiceView,
  StatementPreview,
  TargetFundView,
  UpdateTargetFundDto,
  CreateTargetFundDto,
} from '@gsk/shared';
import { NotificationService } from '../notifications/notification.service';
import { PrismaService } from '../prisma/prisma.service';

type InvoiceWithSpot = Prisma.InvoiceGetPayload<{
  include: { spot: { select: { number: true; owner: { select: { fullName: true; isMember: true } } } } };
}>;

/** Сервис начислений, сверки оплат и целевых фондов (Спринт 3). */
@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  private async settings() {
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    if (!settings) throw new BadRequestException('Настройки ГСК не заполнены');
    return settings;
  }

  private requisites(settings: {
    gskName: string;
    inn: string;
    kpp: string | null;
    bankAccount: string;
    bankName: string;
    bik: string;
    corrAccount: string;
  }): BankRequisites {
    return {
      name: settings.gskName,
      inn: settings.inn,
      kpp: settings.kpp,
      account: settings.bankAccount,
      bankName: settings.bankName,
      bik: settings.bik,
      corrAccount: settings.corrAccount,
    };
  }

  private async adminRows(period?: string): Promise<AdminInvoiceRow[]> {
    const invoices = await this.prisma.invoice.findMany({
      where: period ? { period } : undefined,
      include: { spot: { select: { number: true, owner: { select: { fullName: true } } } } },
      orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return invoices.map((invoice) => this.toAdminRow(invoice));
  }

  private toAdminRow(invoice: InvoiceWithSpot): AdminInvoiceRow {
    return {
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
    };
  }

  /** Генерация начислений за месяц. Оплаченные квитанции не перезаписываются. */
  async generate(dto: GenerateInvoicesDto): Promise<InvoiceGenerationResult> {
    const settings = await this.settings();
    const spots = await this.prisma.parkingSpot.findMany({
      include: {
        owner: { select: { fullName: true, isMember: true } },
        meters: { include: { readings: true } },
      },
      orderBy: { number: 'asc' },
    });

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let spotsWithoutReadings = 0;

    for (const spot of spots) {
      const electricity = { totalKopecks: 0, hasReadings: false };
      for (const meter of spot.meters) {
        const readings = [...meter.readings].sort((a, b) => a.period.localeCompare(b.period));
        const current = readings.find((reading) => reading.period === dto.period);
        const previous = [...readings].reverse().find((reading) => reading.period < dto.period);
        if (!current || !previous) continue;
        const calculated = calcElectricityKopecks({
          valueT1: Number(current.valueT1),
          valueT2: current.valueT2 != null ? Number(current.valueT2) : null,
          previousT1: Number(previous.valueT1),
          previousT2: previous.valueT2 != null ? Number(previous.valueT2) : null,
          isTwoTariff: meter.isTwoTariff,
          tariffT1Kopecks: settings.electricityT1Kopecks,
          tariffT2Kopecks: settings.electricityT2Kopecks,
        });
        electricity.totalKopecks = calculated.totalKopecks;
        electricity.hasReadings = calculated.hasReadings;
        break;
      }
      if (!electricity.hasReadings) spotsWithoutReadings += 1;

      const baseFeeKopecks = calcFeeKopecks(
        {
          feeCalcMode: settings.feeCalcMode,
          baseTariffKopecks: settings.baseTariffKopecks,
          fixedPartKopecks: settings.fixedPartKopecks,
        },
        Number(spot.areaSqm),
      );
      const purposeText = buildInvoicePurpose({
        isMember: spot.owner.isMember,
        period: dto.period,
        spotNumber: spot.number,
        ownerName: spot.owner.fullName,
      });
      const totalKopecks = baseFeeKopecks + electricity.totalKopecks;

      const existing = await this.prisma.invoice.findUnique({
        where: { spotId_period: { spotId: spot.id, period: dto.period } },
      });
      if (existing?.status === 'PAID' || existing?.paidAt) {
        skipped += 1;
        continue;
      }
      if (existing) {
        await this.prisma.invoice.update({
          where: { id: existing.id },
          data: {
            baseFeeKopecks,
            electricityKopecks: electricity.totalKopecks,
            totalKopecks,
            purposeText,
          },
        });
        updated += 1;
      } else {
        await this.prisma.invoice.create({
          data: {
            spotId: spot.id,
            period: dto.period,
            baseFeeKopecks,
            electricityKopecks: electricity.totalKopecks,
            totalKopecks,
            purposeText,
          },
        });
        created += 1;
      }
    }

    return {
      period: dto.period,
      created,
      updated,
      skipped,
      spotsWithoutReadings,
      rows: await this.adminRows(dto.period),
    };
  }

  /** Ручная сверка: пометить оплаченной, снять с проверки или вернуть в неоплаченные. */
  async setStatus(id: string, dto: InvoiceStatusDto): Promise<AdminInvoiceRow> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: { spot: { select: { number: true, owner: { select: { fullName: true } } } } },
    });
    if (!invoice) throw new NotFoundException('Квитанция не найдена');

    const updated = await this.prisma.invoice.update({
      where: { id },
      data: {
        status: dto.status,
        paidAt: dto.status === 'PAID' ? (invoice.paidAt ?? new Date()) : null,
        paymentSource: 'MANUAL',
        statusChangedAt: new Date(),
      },
      include: { spot: { select: { number: true, owner: { select: { fullName: true } } } } },
    });
    return this.toAdminRow(updated);
  }

  /** Предпросмотр выписки: разбор и сопоставление, без записи в БД. */
  async previewStatement(text: string): Promise<StatementPreview> {
    const payments = parse1cBankStatement(text);
    const invoices = await this.prisma.invoice.findMany({
      where: { status: { in: ['UNPAID', 'OVERDUE', 'VERIFYING'] } },
      include: { spot: { select: { number: true, owner: { select: { fullName: true } } } } },
      orderBy: { period: 'desc' },
      take: 500,
    });
    const matches = matchStatementPayments(
      payments,
      invoices.map((invoice) => ({
        id: invoice.id,
        period: invoice.period,
        spotNumber: invoice.spot.number,
        ownerName: invoice.spot.owner.fullName,
        totalKopecks: invoice.totalKopecks,
        purposeText: invoice.purposeText,
      })),
    );
    const imported = await this.prisma.bankPayment.findMany({
      where: { externalId: { in: payments.map((payment) => payment.externalId) } },
      select: { externalId: true },
    });
    return {
      payments,
      matches,
      appliedExternalIds: imported.map((item) => item.externalId),
    };
  }

  /** Проведение выбранных совпадений: платёж сохраняется, квитанция закрывается. */
  async applyStatement(dto: ApplyStatementDto): Promise<{ applied: number; skipped: number }> {
    let applied = 0;
    let skipped = 0;
    for (const match of dto.matches) {
      const invoice = await this.prisma.invoice.findUnique({ where: { id: match.invoiceId } });
      if (!invoice || invoice.status === 'PAID') {
        skipped += 1;
        continue;
      }
      const exists = await this.prisma.bankPayment.findUnique({
        where: { externalId: match.payment.externalId },
      });
      if (exists) {
        skipped += 1;
        continue;
      }
      await this.prisma.$transaction([
        this.prisma.bankPayment.create({
          data: {
            externalId: match.payment.externalId,
            date: match.payment.date,
            documentNumber: match.payment.documentNumber,
            amountKopecks: match.payment.amountKopecks,
            payerName: match.payment.payerName,
            recipientName: match.payment.recipientName,
            purpose: match.payment.purpose,
            invoiceId: invoice.id,
          },
        }),
        this.prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            status: 'PAID',
            paidAt: new Date(),
            paymentSource: 'STATEMENT',
            statusChangedAt: new Date(),
          },
        }),
      ]);
      applied += 1;
    }
    return { applied, skipped };
  }

  /** Квитанции пайщика с QR, детализацией э/э и реквизитами. */
  async portalInvoices(userId: string, role: UserRole): Promise<PortalInvoiceView[]> {
    const settings = await this.settings();
    const scope = role === UserRole.ADMIN ? {} : { ownerId: userId };
    const spots = await this.prisma.parkingSpot.findMany({
      where: scope,
      select: { id: true },
    });
    const spotIds = spots.map((spot) => spot.id);
    const invoices = await this.prisma.invoice.findMany({
      where: { spotId: { in: spotIds } },
      include: {
        spot: {
          select: {
            number: true,
            owner: { select: { fullName: true, isMember: true } },
          },
        },
      },
      orderBy: [{ period: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });
    const meters = await this.prisma.meter.findMany({
      where: { spotId: { in: spotIds } },
      include: { readings: true },
    });
    const requisites = this.requisites(settings);

    return invoices.map((invoice) => {
      const meter = meters.find(
        (item) =>
          item.spotId === invoice.spotId &&
          item.readings.some((reading) => reading.period === invoice.period),
      );
      const readings = meter ? [...meter.readings].sort((a, b) => a.period.localeCompare(b.period)) : [];
      const current = readings.find((reading) => reading.period === invoice.period);
      const previous = [...readings].reverse().find((reading) => reading.period < invoice.period);
      const consumption = current
        ? calcElectricityKopecks({
            valueT1: Number(current.valueT1),
            valueT2: current.valueT2 != null ? Number(current.valueT2) : null,
            previousT1: previous ? Number(previous.valueT1) : null,
            previousT2: previous?.valueT2 != null ? Number(previous.valueT2) : null,
            isTwoTariff: meter?.isTwoTariff ?? false,
            tariffT1Kopecks: settings.electricityT1Kopecks,
            tariffT2Kopecks: settings.electricityT2Kopecks,
          })
        : {
            consumptionT1: 0,
            consumptionT2: 0,
            kopecksT1: 0,
            kopecksT2: 0,
            totalKopecks: 0,
            hasReadings: false,
          };

      return {
        id: invoice.id,
        period: invoice.period,
        spotNumber: invoice.spot.number,
        ownerName: invoice.spot.owner.fullName,
        baseFeeKopecks: invoice.baseFeeKopecks,
        targetFeeKopecks: invoice.targetFeeKopecks,
        electricityKopecks: invoice.electricityKopecks,
        totalKopecks: invoice.totalKopecks,
        purposeText: invoice.purposeText,
        status: invoice.status as PortalInvoiceView['status'],
        paidAt: invoice.paidAt?.toISOString() ?? null,
        dueDate: invoiceDueDate(invoice.period, settings.invoiceDueDay),
        qrString: buildPaymentQR(requisites, {
          purpose: invoice.purposeText,
          amountKopecks: invoice.totalKopecks,
        }),
        requisites,
        consumption: {
          consumptionT1: consumption.consumptionT1,
          consumptionT2: consumption.consumptionT2,
          hasReadings: consumption.hasReadings,
        },
      };
    });
  }

  /** Кнопка «Я оплатил»: квитанция уходит на проверку, бухгалтер и председатель получают уведомление. */
  async markPaidByOwner(userId: string, role: UserRole, invoiceId: string): Promise<{ status: string }> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { spot: { select: { ownerId: true, number: true } } },
    });
    if (!invoice) throw new NotFoundException('Квитанция не найдена');
    if (role !== UserRole.ADMIN && invoice.spot.ownerId !== userId) {
      throw new ForbiddenException('Это не ваша квитанция');
    }
    if (invoice.status !== 'UNPAID' && invoice.status !== 'OVERDUE') {
      throw new BadRequestException('Эту квитанцию нельзя отправить на проверку');
    }

    await this.prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: 'VERIFYING', paymentSource: 'SELF', statusChangedAt: new Date() },
    });
    await this.notify(
      'Пайщик сообщил об оплате',
      `Место №${invoice.spot.number}, период ${invoice.period}. Требуется проверка оплаты.`,
      '/admin/finance',
    );
    return { status: 'VERIFYING' };
  }

  private async notify(title: string, body: string, link: string): Promise<void> {
    const recipients = await this.prisma.user.findMany({
      where: {
        role: { in: [UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.ACCOUNTANT] },
        isActive: true,
      },
      select: { id: true },
    });
    for (const user of recipients) {
      await this.notifications.notify({
        userId: user.id,
        type: NotificationType.INVOICE,
        title,
        body,
        link,
      });
    }
  }

  private async fundView(fund: {
    id: string;
    title: string;
    description: string | null;
    goalKopecks: number;
    raisedKopecks: number;
    isActive: boolean;
    createdAt: Date;
  }): Promise<TargetFundView> {
    const settings = await this.settings();
    const requisites = this.requisites(settings);
    const remaining = Math.max(0, fund.goalKopecks - fund.raisedKopecks);
    return {
      id: fund.id,
      title: fund.title,
      description: fund.description,
      goalKopecks: fund.goalKopecks,
      raisedKopecks: fund.raisedKopecks,
      progressPercent:
        fund.goalKopecks > 0
          ? Math.min(100, Math.round((fund.raisedKopecks / fund.goalKopecks) * 100))
          : 0,
      isActive: fund.isActive,
      createdAt: fund.createdAt.toISOString(),
      requisites,
      ...(remaining > 0
        ? {
            qrString: buildPaymentQR(requisites, {
              purpose: `Целевой взнос «${fund.title}»`,
              amountKopecks: remaining,
            }),
          }
        : {}),
    };
  }

  async funds(activeOnly: boolean): Promise<TargetFundView[]> {
    const funds = await this.prisma.targetFund.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(funds.map((fund) => this.fundView(fund)));
  }

  async createFund(dto: CreateTargetFundDto): Promise<TargetFundView> {
    const fund = await this.prisma.targetFund.create({ data: dto });
    return this.fundView(fund);
  }

  async updateFund(id: string, dto: UpdateTargetFundDto): Promise<TargetFundView> {
    const fund = await this.prisma.targetFund.findUnique({ where: { id } });
    if (!fund) throw new NotFoundException('Целевой сбор не найден');
    const updated = await this.prisma.targetFund.update({ where: { id }, data: dto });
    return this.fundView(updated);
  }
}
