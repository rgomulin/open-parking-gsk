import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  METER_EDITOR_ROLES,
  currentMeterPeriod,
  isMeterPeriodEditable,
  validateMeterValues,
} from '@gsk/shared';
import type {
  MeterEditability,
  MeterReport,
  MeterReportQueryDto,
  MeterReportRow,
  MeterReadingView,
  MyMeter,
  PublicMeterSettings,
  SubmitMeterReadingDto,
} from '@gsk/shared';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { MeterStorageService } from './meter-storage.service';

type ReadingWithSubmitter = Prisma.MeterReadingGetPayload<{
  include: { submittedBy: { select: { fullName: true } } };
}>;

const EXPORT_HEADERS = [
  'Номер места',
  'ФИО',
  '№ счётчика',
  'Предыдущие Т1',
  'Текущие Т1',
  'Расход Т1',
  'Предыдущие Т2',
  'Текущие Т2',
  'Расход Т2',
  'Дата сдачи',
] as const;

@Injectable()
export class MetersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: MeterStorageService,
  ) {}

  /** Пайщик видит и редактирует показания только по своим местам. */
  private async ownedMeter(meterId: string, userId: string, role: UserRole) {
    const meter = await this.prisma.meter.findUnique({
      where: { id: meterId },
      include: { spot: true },
    });
    if (!meter) throw new NotFoundException('Счётчик не найден');
    if (role !== UserRole.ADMIN && meter.spot.ownerId !== userId) {
      throw new ForbiddenException('Этот счётчик не привязан к вашим машино-местам');
    }
    return meter;
  }

  private async toView(reading: ReadingWithSubmitter): Promise<MeterReadingView> {
    return {
      id: reading.id,
      period: reading.period,
      valueT1: reading.valueT1.toString(),
      valueT2: reading.valueT2?.toString() ?? null,
      photoKey: reading.photoUrl,
      photoUrl: await this.storage.signedUrl(reading.photoUrl),
      submittedAt: reading.submittedAt.toISOString(),
      isManual: reading.isManual,
      submittedBy: reading.submittedBy?.fullName ?? null,
      note: reading.note,
    };
  }

  async publicSettings(): Promise<PublicMeterSettings> {
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    return {
      requireMeterPhoto: settings?.requireMeterPhoto ?? false,
      meterSubmissionDeadlineDay: settings?.meterSubmissionDeadlineDay ?? 10,
      electricityT1Kopecks: settings?.electricityT1Kopecks ?? 0,
      electricityT2Kopecks: settings?.electricityT2Kopecks ?? 0,
    };
  }

  /**
   * Единое правило доступа к данным period:
   * до срока сдачи — редактируют все; после — только роли из METER_EDITOR_ROLES
   * и только если квитанция за этот период ещё не оплачена. Фото удаляется всегда.
   */
  private async editability(
    meter: { id: string; spotId: string },
    period: string,
    role: UserRole,
    isManual: boolean,
    settings: PublicMeterSettings,
  ): Promise<MeterEditability> {
    const withinDeadline = isMeterPeriodEditable(period, settings.meterSubmissionDeadlineDay);
    const canOverride = isManual && METER_EDITOR_ROLES.includes(role);
    const invoice = await this.prisma.invoice.findUnique({
      where: { spotId_period: { spotId: meter.spotId, period } },
    });
    const invoicePaid = Boolean(invoice && (invoice.status === 'PAID' || invoice.paidAt));

    let editable = withinDeadline;
    let reason: string | null = null;
    if (!withinDeadline) {
      if (!canOverride) {
        reason =
          `Срок сдачи показаний за ${period} истёк (до ${settings.meterSubmissionDeadlineDay} числа следующего месяца): ` +
          'данные можно только просматривать.';
      } else if (invoicePaid) {
        reason = `Квитанция за ${period} оплачена — данные изменять нельзя. Ошибочно загруженное фото можно удалить.`;
      } else {
        editable = true;
      }
    }
    return { period, editable, canOverride, invoicePaid, photoDeletable: true, reason };
  }

  async getEditability(
    userId: string,
    role: UserRole,
    meterId: string,
    period: string,
    isManual: boolean,
  ): Promise<MeterEditability> {
    const meter = isManual
      ? await this.prisma.meter.findUnique({ where: { id: meterId } })
      : await this.ownedMeter(meterId, userId, role);
    if (!meter) throw new NotFoundException('Счётчик не найден');
    return this.editability(meter, period, role, isManual, await this.publicSettings());
  }

  async myMeters(userId: string, role: UserRole): Promise<MyMeter[]> {
    const meters = await this.prisma.meter.findMany({
      where: { spot: role === UserRole.ADMIN ? {} : { ownerId: userId } },
      include: {
        spot: { select: { id: true, number: true } },
        readings: { orderBy: { period: 'desc' } },
      },
      orderBy: [{ spot: { number: 'asc' } }, { serialNumber: 'asc' }],
    });
    const period = currentMeterPeriod();

    return Promise.all(
      meters.map(async (meter) => {
        const readings = await Promise.all(
          meter.readings.map((reading) =>
            this.toView({ ...reading, submittedBy: null } as ReadingWithSubmitter),
          ),
        );
        return {
          id: meter.id,
          serialNumber: meter.serialNumber,
          isTwoTariff: meter.isTwoTariff,
          spot: { id: meter.spot.id, number: meter.spot.number },
          readings,
          lastReading: readings[0] ?? null,
          currentReading: readings.find((reading) => reading.period === period) ?? null,
          previousReading: readings.find((reading) => reading.period < period) ?? null,
        };
      }),
    );
  }

  async uploadPhoto(
    userId: string,
    role: UserRole,
    meterId: string,
    file: Express.Multer.File,
  ): Promise<{ photoKey: string; photoUrl: string | null }> {
    await this.ownedMeter(meterId, userId, role);
    const photoKey = await this.storage.putMeterPhoto(meterId, file);
    return { photoKey, photoUrl: await this.storage.signedUrl(photoKey) };
  }

  /**
   * Запись показаний. Одна и та же логика используется для сдачи пайщиком
   * и ручной корректировки председателем/администратором (isManual = true).
   */
  async saveReading(
    userId: string,
    role: UserRole,
    dto: SubmitMeterReadingDto & { meterId: string },
    isManual: boolean,
  ): Promise<MeterReadingView> {
    const meter = isManual
      ? await this.prisma.meter.findUnique({ where: { id: dto.meterId } })
      : await this.ownedMeter(dto.meterId, userId, role);
    if (!meter) throw new NotFoundException('Счётчик не найден');
    const settings = await this.publicSettings();
    const access = await this.editability(meter, dto.period, role, isManual, settings);
    if (!access.editable) {
      throw new ForbiddenException(
        access.reason ?? 'Изменение показаний за этот период запрещено',
      );
    }

    const readings = await this.prisma.meterReading.findMany({
      where: { meterId: meter.id },
      orderBy: { period: 'asc' },
    });
    const existing = readings.find((reading) => reading.period === dto.period) ?? null;
    const previous = [...readings].reverse().find((reading) => reading.period < dto.period) ?? null;
    const next = readings.find((reading) => reading.period > dto.period) ?? null;

    const photoKey = dto.photoKey?.trim() || null;
    if (photoKey && !photoKey.startsWith(`meters/${meter.id}/`)) {
      throw new BadRequestException('Фото относится к другому счётчику');
    }
    const valueT2 = meter.isTwoTariff ? (dto.valueT2 ?? null) : null;

    const issues = validateMeterValues(
      { period: dto.period, valueT1: dto.valueT1, valueT2, photoKey },
      {
        isTwoTariff: meter.isTwoTariff,
        previousPeriod: previous?.period ?? null,
        previousT1: previous ? Number(previous.valueT1) : null,
        previousT2: previous?.valueT2 != null ? Number(previous.valueT2) : null,
        nextPeriod: next?.period ?? null,
        nextT1: next ? Number(next.valueT1) : null,
        nextT2: next?.valueT2 != null ? Number(next.valueT2) : null,
        // Ручной ввод по телефону/при обходе не требует фото даже при строгой настройке.
        requirePhoto: isManual ? false : settings.requireMeterPhoto,
      },
    );
    if (issues.length > 0) {
      throw new BadRequestException(issues.map((issue) => issue.message));
    }

    const data = {
      valueT1: new Prisma.Decimal(dto.valueT1.toFixed(2)),
      valueT2: valueT2 === null ? null : new Prisma.Decimal(valueT2.toFixed(2)),
      photoUrl: photoKey,
      note: dto.note?.trim() || null,
      submittedAt: new Date(),
      submittedById: userId,
      isManual,
    };
    const saved = existing
      ? await this.prisma.meterReading.update({
          where: { id: existing.id },
          data,
          include: { submittedBy: { select: { fullName: true } } },
        })
      : await this.prisma.meterReading.create({
          data: { meterId: meter.id, period: dto.period, ...data },
          include: { submittedBy: { select: { fullName: true } } },
        });
    return this.toView(saved);
  }

  /**
   * Снятие фото с уже сданных показаний. Показания и дата сдачи не изменяются —
   * это единственная операция, доступная после истечения срока сдачи периода.
   */
  async removePhoto(
    userId: string,
    role: UserRole,
    meterId: string,
    period: string,
    isManual: boolean,
  ): Promise<MeterReadingView> {
    const meter = isManual
      ? await this.prisma.meter.findUnique({ where: { id: meterId } })
      : await this.ownedMeter(meterId, userId, role);
    if (!meter) throw new NotFoundException('Счётчик не найден');

    const reading = await this.prisma.meterReading.findUnique({
      where: { meterId_period: { meterId: meter.id, period } },
      include: { submittedBy: { select: { fullName: true } } },
    });
    if (!reading) throw new NotFoundException(`Показаний за ${period} не найдено`);
    if (!reading.photoUrl) throw new BadRequestException('У этих показаний нет фото');

    const updated = await this.prisma.meterReading.update({
      where: { id: reading.id },
      data: { photoUrl: null },
      include: { submittedBy: { select: { fullName: true } } },
    });
    await this.storage.removeObject(reading.photoUrl);
    return this.toView(updated);
  }

  async report(query: MeterReportQueryDto, role: UserRole): Promise<MeterReport> {
    const meters = await this.prisma.meter.findMany({
      include: {
        spot: { select: { number: true, owner: { select: { fullName: true } } } },
        readings: { where: { period: { lte: query.period } }, orderBy: { period: 'desc' } },
      },
      orderBy: [{ spot: { number: 'asc' } }, { serialNumber: 'asc' }],
    });

    const allRows: MeterReportRow[] = await Promise.all(
      meters.map(async (meter) => {
        const current = meter.readings.find((reading) => reading.period === query.period) ?? null;
        const previous = meter.readings.find((reading) => reading.period < query.period) ?? null;
        const consumptionT1 =
          current && previous
            ? (Number(current.valueT1) - Number(previous.valueT1)).toFixed(2)
            : null;
        const consumptionT2 =
          current?.valueT2 != null && previous?.valueT2 != null
            ? (Number(current.valueT2) - Number(previous.valueT2)).toFixed(2)
            : null;
        return {
          meterId: meter.id,
          spotNumber: meter.spot.number,
          ownerName: meter.spot.owner.fullName,
          serialNumber: meter.serialNumber,
          isTwoTariff: meter.isTwoTariff,
          previous: {
            period: previous?.period ?? null,
            valueT1: previous ? previous.valueT1.toString() : null,
            valueT2: previous?.valueT2?.toString() ?? null,
          },
          current: {
            readingId: current?.id ?? null,
            valueT1: current ? current.valueT1.toString() : null,
            valueT2: current?.valueT2?.toString() ?? null,
            submittedAt: current ? current.submittedAt.toISOString() : null,
            photoKey: current?.photoUrl ?? null,
            photoUrl: await this.storage.signedUrl(current?.photoUrl),
            isManual: current?.isManual ?? false,
            note: current?.note ?? null,
          },
          consumptionT1,
          consumptionT2,
          status: current ? 'SUBMITTED' : 'MISSING',
        };
      }),
    );

    const submitted = allRows.filter((row) => row.status === 'SUBMITTED').length;
    const rows =
      query.status === 'ALL'
        ? allRows
        : allRows.filter((row) => row.status === query.status);
    return {
      period: query.period,
      canEdit: METER_EDITOR_ROLES.includes(role),
      summary: { total: allRows.length, submitted, missing: allRows.length - submitted },
      rows,
    };
  }

  /** SheetJS: ведомость за месяц в формате .xlsx. */
  async exportReport(period: string): Promise<Buffer> {
    const report = await this.report({ period, status: 'ALL' }, UserRole.ADMIN);
    const numeric = (value: string | null): number | '' => (value === null ? '' : Number(value));
    const body = report.rows.map((row) => [
      row.spotNumber,
      row.ownerName,
      row.serialNumber,
      numeric(row.previous.valueT1),
      numeric(row.current.valueT1),
      numeric(row.consumptionT1),
      row.isTwoTariff ? numeric(row.previous.valueT2) : '',
      row.isTwoTariff ? numeric(row.current.valueT2) : '',
      row.isTwoTariff ? numeric(row.consumptionT2) : '',
      row.current.submittedAt
        ? row.current.submittedAt.slice(0, 16).replace('T', ' ')
        : '',
    ]);

    const sheet = XLSX.utils.aoa_to_sheet([[...EXPORT_HEADERS], ...body]);
    sheet['!cols'] = [14, 32, 18, 16, 14, 12, 16, 14, 12, 20].map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Ведомость');
    return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
  }
}
