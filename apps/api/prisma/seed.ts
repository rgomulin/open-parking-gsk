import { Prisma, PrismaClient, FeeCalcMode, VoteWeightMode, VoterScope } from '@prisma/client';
import { hashSync } from 'bcryptjs';
import { buildInvoicePurpose, calcElectricityKopecks, calcFeeKopecks, normalizePlateNumber } from '@gsk/shared';
import * as Minio from 'minio';
import { randomBytes } from 'node:crypto';
import { buildProtocolPdf } from '../src/voting/protocol-pdf';

const prisma = new PrismaClient();
const period = new Date().toISOString().slice(0, 7);
const passwordHash = hashSync('Password123!', 10);

/** Демо-история строится относительно текущего месяца, чтобы seed оставался воспроизводимым. */
function periodMonthsAgo(months: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1))
    .toISOString()
    .slice(0, 7);
}
const previousPeriod = periodMonthsAgo(1);
const twoMonthsAgo = periodMonthsAgo(2);

const TARIFF_KOPECKS = 15_000; // 150 ₽ за 1 м² в месяц

/** Спринт 8: все настройки уведомлений по умолчанию включены (в том числе notifyProxy). */
const NOTIFICATION_PREF_DEFAULTS = {
  remindMeters: true,
  remindInvoices: true,
  remindPolls: true,
  notifyTickets: true,
  notifyVehicleBlock: true,
  notifyViolations: true,
  notifyProxy: true,
  channelInApp: true,
  channelMax: true,
  channelWebPush: true,
} as const;

const demoUsers = [
  {
    phone: '+79160000001',
    email: 'admin@gsk.local',
    fullName: 'Иванов Иван Иванович (администратор)',
    role: 'ADMIN' as const,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: false,
    egrnDetails: 'Выписка ЕГРН № 77/001/2024-123 от 12.01.2024',
    consent: true,
  },
  {
    phone: '+79160000002',
    email: 'board@gsk.local',
    fullName: 'Петров Пётр Петрович (правление)',
    role: 'BOARD_MEMBER' as const,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: false,
    egrnDetails: 'Выписка ЕГРН № 77/001/2024-124 от 15.01.2024',
    consent: false, // демонстрация согласия по 152-ФЗ при первом входе
  },
  {
    phone: '+79160000007',
    email: 'chairman@gsk.local',
    fullName: 'Соколов Сергей Сергеевич (председатель правления, сторонний)',
    role: 'CHAIRMAN' as const,
    // Сторонний председатель по трудовому договору: не член и не собственник.
    isMember: false,
    isOwnerNonMember: false,
    isStaff: true,
    egrnDetails: null,
    consent: false,
  },
  {
    phone: '+79160000008',
    email: 'accountant@gsk.local',
    fullName: 'Николаева Елена Николаевна (бухгалтер)',
    role: 'ACCOUNTANT' as const,
    isMember: false,
    isOwnerNonMember: false,
    isStaff: true, // сотрудник по трудовому договору
    egrnDetails: null,
    consent: false,
  },
  {
    phone: '+79160000003',
    email: 'security@gsk.local',
    fullName: 'Сидоров Сидор Сидорович (охрана)',
    role: 'SECURITY' as const,
    isMember: false,
    isOwnerNonMember: false,
    isStaff: true,
    egrnDetails: null,
    consent: false,
  },
  {
    phone: '+79160000004',
    email: 'user1@gsk.local',
    fullName: 'Кузнецова Анна Сергеевна',
    role: 'USER' as const,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: false,
    egrnDetails: 'Выписка ЕГРН № 77/001/2024-201 от 02.02.2024',
    consent: false,
  },
  {
    phone: '+79160000005',
    email: 'user2@gsk.local',
    fullName: 'Смирнов Алексей Викторович',
    role: 'USER' as const,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: false,
    egrnDetails: null, // собственность не зарегистрирована — статус члена ГСК по реестру
    consent: false,
  },
  {
    phone: '+79160000006',
    email: 'user3@gsk.local',
    fullName: 'Орлова Мария Дмитриевна',
    role: 'USER' as const,
    isMember: false,
    isOwnerNonMember: true,
    isStaff: false,
    egrnDetails: 'Выписка ЕГРН № 77/001/2024-305 от 20.03.2024',
    consent: false,
  },
  {
    // Сотрудник ГСК, который не является членом, но владеет машино-местом.
    phone: '+79160000009',
    email: 'staff-owner@gsk.local',
    fullName: 'Гаврилов Гавриил Гаврилович (сотрудник-собственник)',
    role: 'USER' as const,
    isMember: false,
    isOwnerNonMember: true,
    isStaff: true,
    egrnDetails: 'Выписка ЕГРН № 77/001/2024-306 от 22.03.2024',
    consent: false,
  },
  {
    // Сотрудник ГСК, одновременно являющийся членом кооператива.
    phone: '+79160000010',
    email: 'staff-member@gsk.local',
    fullName: 'Дмитриева Дарья Дмитриевна (сотрудник-член ГСК)',
    role: 'USER' as const,
    isMember: true,
    isOwnerNonMember: false,
    isStaff: true,
    egrnDetails: null,
    consent: false,
  },
];

const demoSpots = [
  { number: 'A-101', level: '-1', areaSqm: 14.5, ownerPhone: '+79160000004' },
  { number: 'A-102', level: '-1', areaSqm: 16.2, ownerPhone: '+79160000005' },
  { number: 'B-205', level: '-2', areaSqm: 13.8, ownerPhone: '+79160000006' },
  { number: 'B-206', level: '-2', areaSqm: 18.0, ownerPhone: '+79160000001' },
  { number: 'C-301', level: '-3', areaSqm: 15.5, ownerPhone: '+79160000002' },
  { number: 'A-103', level: '-1', areaSqm: 15.1, ownerPhone: '+79160000009' },
  { number: 'C-302', level: '-3', areaSqm: 14.2, ownerPhone: '+79160000010' },
];

interface DemoMeter {
  spot: string;
  serial: string;
  isTwoTariff: boolean;
  readings: Array<{ period: string; t1: number; t2?: number | null }>;
}

/** Одно- и двухтарифные счётчики с историей; часть мест сдала текущий месяц, часть — нет. */
const demoMeters: DemoMeter[] = [
  {
    spot: 'A-101',
    serial: 'ЭМ-A101',
    isTwoTariff: false,
    readings: [
      { period: twoMonthsAgo, t1: 990 },
      { period: previousPeriod, t1: 1180.5 },
    ],
  },
  {
    spot: 'A-101',
    serial: 'ЭМ-A101-2',
    isTwoTariff: true,
    readings: [
      { period: twoMonthsAgo, t1: 430, t2: 210 },
      { period: previousPeriod, t1: 512, t2: 268 },
    ],
  },
  {
    spot: 'A-102',
    serial: 'ЭМ-A102',
    isTwoTariff: true,
    readings: [
      { period: twoMonthsAgo, t1: 1980, t2: 870 },
      { period: previousPeriod, t1: 2150, t2: 980 },
    ],
  },
  {
    spot: 'B-205',
    serial: 'ЭМ-B205',
    isTwoTariff: false,
    readings: [
      { period: twoMonthsAgo, t1: 720 },
      { period: previousPeriod, t1: 860 },
      { period, t1: 912 },
    ],
  },
  {
    spot: 'B-206',
    serial: 'ЭМ-B206',
    isTwoTariff: true,
    readings: [
      { period: twoMonthsAgo, t1: 2870, t2: 1310 },
      { period: previousPeriod, t1: 3100, t2: 1450 },
      { period, t1: 3185, t2: 1510 },
    ],
  },
  {
    spot: 'C-301',
    serial: 'ЭМ-C301',
    isTwoTariff: false,
    readings: [{ period: previousPeriod, t1: 1740 }],
  },
];

/**
 * Демо-файлы в локальном MinIO. Если хранилище не поднято — seed всё равно
 * создаёт записи в БД, но скачивание ссылок будет недоступно.
 */
let demoStorage: Minio.Client | null = null;
const demoBucket = process.env.MINIO_BUCKET || 'gsk-docs';

async function putDemoPdf(key: string, title: string): Promise<number | null> {
  if (!demoStorage) return null;
  try {
    const pdf = await buildProtocolPdf({
      pageSize: 'A4',
      content: [
        { text: title, fontSize: 16, bold: true, margin: [0, 0, 0, 12] as [number, number, number, number] },
        { text: 'Демонстрационный документ тестового ГСК. Спринт 4.' },
      ],
    });
    // pdfmake под tsx может вернуть Uint8Array — MinIO принимает только Buffer.
    const buffer = Buffer.from(pdf);
    await demoStorage.putObject(demoBucket, key, buffer, buffer.length, {
      'Content-Type': 'application/pdf',
    });
    return buffer.length;
  } catch (error) {
    console.warn(`Не удалось загрузить демо-файл ${key}: ${String(error)}`);
    return null;
  }
}

/** Спринт 7: заглушка фото нарушения/обхода вместо реальной камеры. */
async function putDemoImage(key: string): Promise<string | null> {
  if (!demoStorage) return null;
  try {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
      'base64',
    );
    await demoStorage.putObject(demoBucket, key, png, png.length, { 'Content-Type': 'image/png' });
    return key;
  } catch (error) {
    console.warn(`Не удалось загрузить демо-фото ${key}: ${String(error)}`);
    return null;
  }
}

async function initDemoStorage(): Promise<void> {
  try {
    const client = new Minio.Client({
      endPoint: process.env.MINIO_ENDPOINT || 'localhost',
      port: Number(process.env.MINIO_PORT || 9000),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ROOT_USER || 'minioadmin',
      secretKey: process.env.MINIO_ROOT_PASSWORD || 'minioadmin',
    });
    if (!(await client.bucketExists(demoBucket))) {
      await client.makeBucket(demoBucket, 'us-east-1');
    }
    demoStorage = client;
  } catch (error) {
    console.warn(`MinIO недоступен, демо-файлы не загружены: ${String(error)}`);
    demoStorage = null;
  }
}

async function main(): Promise<void> {
  console.log('🌱 Seed: начало');
  await initDemoStorage();
  // Импорт выписки — демо-операция: сбрасываем её, чтобы seed оставался воспроизводимым.
  await prisma.bankPayment.deleteMany({});
  // Спринт 5: убираем следы сценарных проверок и счётчик антиспама «Мешает выехать».
  await prisma.vehicleBlockAlert.deleteMany({});
  await prisma.ticket.deleteMany({ where: { description: { startsWith: 'Тест спринта 5' } } });
  await prisma.classifiedAd.deleteMany({ where: { title: { startsWith: 'Тест спринта 5' } } });
  await prisma.notification.deleteMany({
    where: { type: { in: ['TICKET', 'VEHICLE_BLOCK', 'VIOLATION'] } },
  });
  // Спринт 7: пересоздаём чек-листы и нарушения, чтобы seed оставался воспроизводимым.
  await prisma.violation.deleteMany({});
  await prisma.maintenanceLog.deleteMany({});
  await prisma.maintenanceTask.deleteMany({});
  await prisma.ticket.deleteMany({ where: { description: { startsWith: 'Обход охраны:' } } });

  const settings = await prisma.systemSettings.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      gskName: 'ГСК «Подземный паркинг»',
      inn: '7707083893',
      kpp: '770701001',
      bankAccount: '40703810600000000001',
      bankName: 'ПАО «Сбербанк»',
      bik: '044525225',
      corrAccount: '30101810400000000225',
      feeCalcMode: FeeCalcMode.PER_SQM,
      voteWeightMode: VoteWeightMode.BY_AREA,
      baseTariffKopecks: TARIFF_KOPECKS,
      fixedPartKopecks: 0,
      electricityT1Kopecks: 380,
      electricityT2Kopecks: 210,
      meterSubmissionDeadlineDay: 10,
      invoiceDueDay: 10,
    },
    // Повторный seed сбрасывает демо-настройки срока оплаты к 10-му числу.
    update: { invoiceDueDay: 10 },
  });

  const users = new Map<string, string>();
  for (const data of demoUsers) {
    const user = await prisma.user.upsert({
      where: { phone: data.phone },
      create: {
        phone: data.phone,
        email: data.email,
        passwordHash,
        fullName: data.fullName,
        role: data.role as never,
        isMember: data.isMember,
        isOwnerNonMember: data.isOwnerNonMember,
        isStaff: data.isStaff,
        egrnDetails: data.egrnDetails,
        pdnConsentAt: data.consent ? new Date() : null,
      },
      update: {
        email: data.email,
        passwordHash,
        fullName: data.fullName,
        role: data.role as never,
        isMember: data.isMember,
        isOwnerNonMember: data.isOwnerNonMember,
        isStaff: data.isStaff,
        egrnDetails: data.egrnDetails,
        // Seed воспроизводим: согласие сбрасывается к демо-состоянию.
        pdnConsentAt: data.consent ? new Date() : null,
      },
    });
    users.set(data.phone, user.id);

    await prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...NOTIFICATION_PREF_DEFAULTS },
      update: {},
    });
  }
  // Спринт 8: бэкап для всех уже существующих пользователей (созданных не через seed
  // или до появления некоторых флагов). Повторный seed не перезаписывает выбор пайщика.
  const allUserIds = await prisma.user.findMany({ select: { id: true } });
  await prisma.notificationPreference.createMany({
    data: allUserIds.map(({ id }) => ({ userId: id, ...NOTIFICATION_PREF_DEFAULTS })),
    skipDuplicates: true,
  });
  console.log(`   👤 пользователей: ${users.size}`);

  for (const spot of demoSpots) {
    const ownerId = users.get(spot.ownerPhone)!;
    const saved = await prisma.parkingSpot.upsert({
      where: { number: spot.number },
      create: {
        number: spot.number,
        level: spot.level,
        areaSqm: spot.areaSqm,
        ownerId,
      },
      update: { level: spot.level, areaSqm: spot.areaSqm, ownerId },
    });

    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    const baseFeeKopecks = calcFeeKopecks(
      {
        feeCalcMode: settings.feeCalcMode as FeeCalcMode,
        baseTariffKopecks: settings.baseTariffKopecks,
        fixedPartKopecks: settings.fixedPartKopecks,
      },
      spot.areaSqm,
    );
    const electricityKopecks = Math.round(settings.electricityT1Kopecks * 3);
    const purposeText = buildInvoicePurpose({
      isMember: owner.isMember,
      period,
      spotNumber: spot.number,
      ownerName: owner.fullName,
    });
    // A-102 демонстрирует квитанцию, отправленную пайщиком на проверку.
    const verifying = spot.number === 'A-102';
    await prisma.invoice.upsert({
      where: { spotId_period: { spotId: saved.id, period } },
      create: {
        spotId: saved.id,
        period,
        baseFeeKopecks,
        electricityKopecks,
        totalKopecks: baseFeeKopecks + electricityKopecks,
        purposeText,
        status: verifying ? 'VERIFYING' : 'UNPAID',
        paymentSource: verifying ? 'SELF' : null,
      },
      update: {
        baseFeeKopecks,
        electricityKopecks,
        totalKopecks: baseFeeKopecks + electricityKopecks,
        purposeText,
        status: verifying ? 'VERIFYING' : 'UNPAID',
        paymentSource: verifying ? 'SELF' : null,
        paidAt: null,
      },
    });
  }
  console.log(`   🅿️  машино-мест: ${demoSpots.length}`);

  for (const data of demoMeters) {
    const spot = await prisma.parkingSpot.findUniqueOrThrow({ where: { number: data.spot } });
    let meter = await prisma.meter.findFirst({ where: { serialNumber: data.serial } });
    if (!meter) {
      meter = await prisma.meter.create({
        data: {
          spotId: spot.id,
          serialNumber: data.serial,
          isTwoTariff: data.isTwoTariff,
        },
      });
    } else if (meter.spotId !== spot.id || meter.isTwoTariff !== data.isTwoTariff) {
      meter = await prisma.meter.update({
        where: { id: meter.id },
        data: { spotId: spot.id, isTwoTariff: data.isTwoTariff },
      });
    }

    // Повторный seed воспроизводим: убираем показания, не описанные в демо-наборе
    // (например, текущий месяц от предыдущего запуска — чтобы оставались «не сдавшие»).
    await prisma.meterReading.deleteMany({
      where: {
        meterId: meter.id,
        period: { notIn: data.readings.map((reading) => reading.period) },
      },
    });
    for (const reading of data.readings) {
      await prisma.meterReading.upsert({
        where: { meterId_period: { meterId: meter.id, period: reading.period } },
        create: {
          meterId: meter.id,
          period: reading.period,
          valueT1: reading.t1,
          valueT2: reading.t2 ?? null,
        },
        update: { valueT1: reading.t1, valueT2: reading.t2 ?? null },
      });
    }
  }
  console.log(`   ⚡ счётчиков: ${demoMeters.length}`);

  // Электроэнергия в демо-квитанциях считается из реальных показаний, как и в генераторе.
  const periodInvoices = await prisma.invoice.findMany({
    where: { period },
    include: { spot: { include: { meters: { include: { readings: true } } } } },
  });
  for (const invoice of periodInvoices) {
    let electricityKopecks = 0;
    for (const meter of invoice.spot.meters) {
      const readings = [...meter.readings].sort((a, b) => a.period.localeCompare(b.period));
      const current = readings.find((reading) => reading.period === period);
      const previous = [...readings].reverse().find((reading) => reading.period < period);
      if (!current || !previous) continue;
      electricityKopecks = calcElectricityKopecks({
        valueT1: Number(current.valueT1),
        valueT2: current.valueT2 != null ? Number(current.valueT2) : null,
        previousT1: Number(previous.valueT1),
        previousT2: previous.valueT2 != null ? Number(previous.valueT2) : null,
        isTwoTariff: meter.isTwoTariff,
        tariffT1Kopecks: settings.electricityT1Kopecks,
        tariffT2Kopecks: settings.electricityT2Kopecks,
      }).totalKopecks;
      break;
    }
    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { electricityKopecks, totalKopecks: invoice.baseFeeKopecks + electricityKopecks },
    });
  }

  // Спринт 5: 4 автомобиля с номерами в канонической кириллической записи.
  for (const vehicle of [
    { ownerPhone: '+79160000004', plate: 'а123вс 777', model: 'Lada Granta' },
    { ownerPhone: '+79160000005', plate: 'B234UK199', model: 'Kia Rio' },
    { ownerPhone: '+79160000006', plate: 'С345ОР777', model: 'Renault Logan' },
    { ownerPhone: '+79160000001', plate: 'е456mx 777', model: 'Hyundai Solaris' },
  ]) {
    const plateNumber = normalizePlateNumber(vehicle.plate);
    const userId = users.get(vehicle.ownerPhone)!;
    const existing = await prisma.vehicle.findFirst({ where: { plateNumber } });
    if (!existing) {
      await prisma.vehicle.create({ data: { plateNumber, model: vehicle.model, userId } });
    } else if (existing.userId !== userId || existing.model !== vehicle.model) {
      await prisma.vehicle.update({
        where: { id: existing.id },
        data: { userId, model: vehicle.model },
      });
    }
  }
  console.log('   🚗 автомобилей: 4');

  const poll = await prisma.poll.findFirst({ where: { title: 'Утверждение сметы на текущий год' } });
  if (poll) {
    // При повторном seed (каждый час в демо) обновляем сроки, иначе голосование
    // остаётся «активным» только в статусе, но с прошедшей датой окончания.
    await prisma.poll.update({
      where: { id: poll.id },
      data: {
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 2 * 864e5),
        endsAt: new Date(Date.now() + 12 * 864e5),
      },
    });
  } else {
    await prisma.poll.create({
      data: {
        title: 'Утверждение сметы на текущий год',
        description: 'Голосование всех собственников по общему имуществу (338-ФЗ).',
        voterScope: VoterScope.ALL_OWNERS,
        quorumPercent: 50.01,
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 2 * 864e5),
        endsAt: new Date(Date.now() + 12 * 864e5),
        questions: {
          create: {
            text: 'Утвердить смету расходов на содержание паркинга?',
            order: 1,
            options: { create: [{ text: 'За' }, { text: 'Против' }, { text: 'Воздержался' }] },
          },
        },
      },
    });
  }

  const membersPoll = await prisma.poll.findFirst({
    where: { title: 'Выборы членов правления' },
  });
  if (membersPoll) {
    await prisma.poll.update({
      where: { id: membersPoll.id },
      data: {
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 864e5),
        endsAt: new Date(Date.now() + 7 * 864e5),
      },
    });
  } else {
    await prisma.poll.create({
      data: {
        title: 'Выборы членов правления',
        description: 'Внутренний вопрос ГСК — голосуют только члены кооператива.',
        voterScope: VoterScope.MEMBERS_ONLY,
        quorumPercent: 50.01,
        status: 'ACTIVE',
        startsAt: new Date(Date.now() - 864e5),
        endsAt: new Date(Date.now() + 7 * 864e5),
        questions: {
          create: {
            text: 'Переизбрать правление в текущем составе?',
            order: 1,
            options: { create: [{ text: 'За' }, { text: 'Против' }] },
          },
        },
      },
    });
  }

  // --- Спринт 4.1: доверенность на внешнего представителя по защищённой ссылке ---
  const principalId = users.get('+79160000004')!; // Кузнецова А.С., член ГСК
  const agentFullName = 'Смирнов Алексей Викторович (внешний представитель)';
  let proxy = await prisma.proxyDocument.findFirst({ where: { principalId, agentFullName } });
  if (!proxy) {
    const key = 'proxies/seed/proxy-kuznetsova-smirnov.pdf';
    await putDemoPdf(key, 'Доверенность на голосование');
    proxy = await prisma.proxyDocument.create({
      data: {
        principalId,
        agentFullName,
        token: randomBytes(32).toString('hex'),
        fileUrl: key,
        validUntil: new Date(Date.now() + 90 * 864e5),
        isApproved: true,
      },
    });
  }

  const activePoll = await prisma.poll.findFirst({
    where: { title: 'Утверждение сметы на текущий год' },
    include: { questions: { include: { options: true }, orderBy: { order: 'asc' } } },
  });
  if (activePoll) {
    if (activePoll.questions.length < 2) {
      await prisma.pollQuestion.create({
        data: {
          pollId: activePoll.id,
          text: 'Утвердить отчёт ревизионной комиссии за прошлый год?',
          order: 2,
          options: { create: [{ text: 'За' }, { text: 'Против' }, { text: 'Воздержался' }] },
        },
      });
    }
    const questions = await prisma.pollQuestion.findMany({
      where: { pollId: activePoll.id },
      include: { options: true },
      orderBy: { order: 'asc' },
    });
    const spotA = await prisma.parkingSpot.findUniqueOrThrow({ where: { number: 'A-101' } });
    const spotB = await prisma.parkingSpot.findUniqueOrThrow({ where: { number: 'B-205' } });

    const castDemoVote = async (
      questionId: string,
      optionId: string,
      spot: { id: string; ownerId: string; areaSqm: Prisma.Decimal },
      voterId: string | null,
      proxyId: string | null,
    ) => {
      const exists = await prisma.vote.findFirst({ where: { questionId, spotId: spot.id } });
      if (!exists) {
        await prisma.vote.create({
          data: {
            pollId: activePoll.id,
            questionId,
            optionId,
            spotId: spot.id,
            ownerId: spot.ownerId,
            voterId,
            proxyId,
            weightSnapshot: new Prisma.Decimal(spot.areaSqm.toString()),
            ipAddress: '127.0.0.1',
          },
        });
      }
    };

    const firstQuestion = questions[0];
    const yes = firstQuestion?.options.find((option) => option.text === 'За');
    if (firstQuestion && yes) {
      await castDemoVote(firstQuestion.id, yes.id, spotA, principalId, null);
      await castDemoVote(firstQuestion.id, yes.id, spotB, users.get('+79160000006')!, null);
    }
    // Голос внешнего представителя по ссылке: voterId = null, владелец места — доверитель.
    const secondQuestion = questions[1];
    const yesSecond = secondQuestion?.options.find((option) => option.text === 'За');
    if (secondQuestion && yesSecond && proxy) {
      await castDemoVote(secondQuestion.id, yesSecond.id, spotA, null, proxy.id);
    }
  }

  // Спринт 5: заявки в разных статусах, чтобы видно было и обработку, и ответ правления.
  for (const [, item] of [
    {
      description: 'Не работает шлагбаум на въезде с улицы.',
      category: 'GATES',
      status: 'NEW' as const,
      spot: 'A-101',
      ownerPhone: '+79160000004',
      adminComment: null,
      daysAgo: 1,
    },
    {
      description: 'Протечка с потолка над машино-местом после дождя.',
      category: 'LEAK',
      status: 'IN_PROGRESS' as const,
      spot: 'A-102',
      ownerPhone: '+79160000005',
      adminComment: 'Заявка принята, вызван подрядчик.',
      daysAgo: 3,
    },
    {
      description: 'Не горит освещение на -2 уровне у въезда.',
      category: 'ELECTRICITY',
      status: 'RESOLVED' as const,
      spot: 'B-205',
      ownerPhone: '+79160000006',
      adminComment: 'Заменена лампа.',
      daysAgo: 7,
    },
    {
      description: 'Нужен пропуск для посетителя на въезд.',
      category: 'PASS',
      status: 'NEW' as const,
      spot: '',
      ownerPhone: '+79160000004',
      adminComment: null,
      daysAgo: 0,
    },
  ].entries()) {
    const spot = item.spot ? await prisma.parkingSpot.findUnique({ where: { number: item.spot } }) : null;
    const createdAt = new Date(Date.now() - item.daysAgo * 864e5);
    const data = {
      userId: users.get(item.ownerPhone)!,
      spotId: spot?.id ?? null,
      category: item.category,
      description: item.description,
      status: item.status,
      adminComment: item.adminComment,
    };
    const existing = await prisma.ticket.findFirst({ where: { description: item.description } });
    if (!existing) {
      await prisma.ticket.create({
        data: { ...data, createdAt, updatedAt: createdAt },
      });
    } else {
      // Повторный seed возвращает демо-статусы и комментарии к исходному состоянию.
      await prisma.ticket.update({ where: { id: existing.id }, data });
    }
  }
  console.log('   📝 заявок: 4');

  // Спринт 7: чек-листы обходов и журнал ППР.
  const securityId = users.get('+79160000003')!;
  const chairmanId = users.get('+79160000007')!;
  const ownerId = users.get('+79160000004')!;
  const spotA101 = await prisma.parkingSpot.findUnique({ where: { number: 'A-101' } });
  const maintenancePhoto = (await putDemoImage('maintenance/seed/gates.jpg')) ?? 'maintenance/seed/gates.jpg';

  const checklist = [
    {
      title: 'Ворота и шлагбаумы',
      category: 'GATES',
      schedule: 'DAILY',
      description: 'Проверка въездной группы и пульта охраны.',
      items: ['Шлагбаум открывается и закрывается', 'Пульт и домофон работают', 'Нет посторонних на въезде'],
    },
    {
      title: 'Пожарные шкафы и датчики',
      category: 'FIRE',
      schedule: 'WEEKLY',
      description: 'Проверка средств пожаротушения и сигнализации.',
      items: ['Пломбы на огнетушителях целы', 'Датчики дыма активны', 'Подъезд к шкафу свободен'],
    },
    {
      title: 'Дренажные приямки и насосы',
      category: 'DRAINAGE',
      schedule: 'WEEKLY',
      description: 'Контроль уровня воды и работы насосов.',
      items: ['Приямок чистый', 'Насос включается', 'Нет запаха сырости'],
    },
  ];
  const createdTasks = [];
  for (const [index, item] of checklist.entries()) {
    createdTasks.push(
      await prisma.maintenanceTask.create({
        data: {
          title: item.title,
          category: item.category,
          schedule: item.schedule,
          description: item.description,
          sortOrder: index,
          items: {
            create: item.items.map((label, itemIndex) => ({ label, sortOrder: itemIndex })),
          },
        },
        include: { items: true },
      }),
    );
  }

  for (const [index, task] of createdTasks.entries()) {
    const items = task.items.slice().sort((a, b) => a.sortOrder - b.sortOrder);
    const issue = index === 1;
    const ticket = issue
      ? await prisma.ticket.create({
          data: {
            userId: securityId,
            category: 'MAINTENANCE',
            description: `Обход охраны: ${task.title}. Пломба на огнетушителе нарушена.`,
            photoUrls: [maintenancePhoto],
            status: 'NEW',
          },
        })
      : null;
    await prisma.maintenanceLog.create({
      data: {
        taskId: task.id,
        performerId: securityId,
        status: issue ? 'ISSUE_FOUND' : 'OK',
        comment: issue ? 'Пломба на огнетушителе нарушена, заявка создана.' : 'Всё в порядке.',
        checkResults: items.map((item) => ({
          itemId: item.id,
          status: issue && item.sortOrder === 0 ? 'ISSUE_FOUND' : 'OK',
          comment: issue && item.sortOrder === 0 ? 'Пломба нарушена' : null,
        })),
        photoKeys: [maintenancePhoto],
        createdTicketId: ticket?.id ?? null,
        completedAt: new Date(Date.now() - (index + 1) * 36e5),
      },
    });
  }

  // Спринт 7: нарушения во всех ключевых статусах у вымышленного пайщика.
  const violationPhoto =
    (await putDemoImage('violations/seed/storage.jpg')) ?? 'violations/seed/storage.jpg';
  for (const item of [
    {
      category: 'STORAGE',
      description: 'В проезде у машино-места A-101 сложены покрышки и канистры.',
      status: 'PENDING_APPROVAL',
      daysAgo: 0,
      deadlineDays: null,
      approver: null,
    },
    {
      category: 'CROSSING_LINE',
      description: 'Автомобиль заехал за разметку и перекрыл проход к соседнему месту.',
      status: 'WARNING_ACTIVE',
      daysAgo: 1,
      deadlineDays: 2,
      approver: chairmanId,
    },
    {
      category: 'UNAUTHORIZED_CHARGING',
      description: 'От общей сети подключён удлинитель для зарядки электромобиля.',
      status: 'BLOCKED',
      daysAgo: 6,
      deadlineDays: -1,
      approver: chairmanId,
    },
  ]) {
    await prisma.violation.create({
      data: {
        category: item.category,
        spotId: spotA101?.id ?? null,
        plateNumber: null,
        description: item.description,
        photoUrls: [violationPhoto],
        status: item.status,
        reporterId: securityId,
        approverId: item.approver,
        deadlineAt:
          item.deadlineDays === null
            ? null
            : new Date(Date.now() + item.deadlineDays * 864e5),
        decisionComment: item.approver ? 'Устранить до указанного срока.' : null,
        createdAt: new Date(Date.now() - item.daysAgo * 864e5),
      },
    });
  }
  await prisma.notification.create({
    data: {
      userId: ownerId,
      type: 'VIOLATION',
      title: 'Предупреждение о нарушении',
      body: 'У машино-места A-101 зафиксировано нарушение. Проверьте раздел «Нарушения».',
      link: '/violations',
    },
  });
  console.log('   🛡️ обходов: 3, нарушений: 3');

  for (const ad of [
    {
      title: 'Сдам машино-место A-101',
      category: 'RENT_OUT',
      description: 'Сдам место на -1 уровне, у лифта.',
      priceText: '7 000 ₽/мес',
      contactInfo: 'через личный кабинет',
      ownerPhone: '+79160000004',
    },
    {
      title: 'Куплю место на -2 уровне',
      category: 'BUY',
      description: 'Рассмотрю предложения по покупке машино-места.',
      priceText: null,
      contactInfo: 'через личный кабинет',
      ownerPhone: '+79160000006',
    },
    {
      title: 'Нашли связку ключей у въезда',
      category: 'LOST_FOUND',
      description: 'Связка ключей с брелоком на парковке у ворот. Забрать у охраны.',
      priceText: null,
      contactInfo: 'пост охраны',
      ownerPhone: '+79160000005',
    },
  ]) {
    const exists = await prisma.classifiedAd.findFirst({ where: { title: ad.title } });
    if (!exists) {
      await prisma.classifiedAd.create({
        data: {
          userId: users.get(ad.ownerPhone)!,
          title: ad.title,
          category: ad.category,
          description: ad.description,
          priceText: ad.priceText,
          contactInfo: ad.contactInfo,
        },
      });
    }
  }

  const user1Id = users.get('+79160000004')!;
  const notification = await prisma.notification.findFirst({
    where: { userId: user1Id, type: 'INVOICE' },
  });
  if (!notification) {
    await prisma.notification.create({
      data: {
        userId: user1Id,
        type: 'INVOICE',
        title: 'Новая квитанция',
        body: `Квитанция за ${period} доступна в разделе «Взносы».`,
        link: '/invoices',
      },
    });
  }

  // Спринт 8: демонстрационный ключ дедупликации Cron. Префикс SEED отделяет его
  // от ключей реальных заданий (METER:, INVOICE:, POLL:), чтобы не глушить напоминания.
  await prisma.reminderLog.createMany({
    data: [
      {
        key: `SEED:METER_REMINDER:${user1Id}:${period}`,
        userId: user1Id,
        type: 'METER_REMINDER',
      },
    ],
    skipDuplicates: true,
  });

  // Три тестовых документа ГСК разных категорий.
  for (const document of [
    { title: 'Устав ГСК', category: 'CHARTER', slug: 'charter' },
    { title: 'Смета доходов и расходов на текущий год', category: 'BUDGET', slug: 'budget' },
    { title: 'Протокол общего собрания (прошлый год)', category: 'PROTOCOL', slug: 'protocol' },
  ]) {
    const key = `documents/seed/${document.slug}.pdf`;
    const sizeBytes = await putDemoPdf(key, document.title);
    const existing = await prisma.gskDocument.findFirst({ where: { title: document.title } });
    if (!existing) {
      await prisma.gskDocument.create({
        data: {
          title: document.title,
          category: document.category,
          fileUrl: key,
          fileName: `${document.slug}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes,
        },
      });
    } else if (existing.fileUrl === 's3://gsk-docs/charter.pdf') {
      // Легаси-запись предыдущего спринта: переводим на реальный ключ MinIO.
      await prisma.gskDocument.update({
        where: { id: existing.id },
        data: {
          fileUrl: key,
          fileName: `${document.slug}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes,
        },
      });
    }
  }

  for (const fund of [
    {
      title: 'Замена въездных ворот',
      description: 'Капитальный ремонт ворот и системы контроля доступа.',
      goalKopecks: 30_000_000,
      raisedKopecks: 18_000_000,
    },
    {
      title: 'Видеонаблюдение паркинга',
      description: 'Установка камер на въезде и на каждом уровне.',
      goalKopecks: 15_000_000,
      raisedKopecks: 4_500_000,
    },
  ]) {
    const existing = await prisma.targetFund.findFirst({ where: { title: fund.title } });
    if (!existing) await prisma.targetFund.create({ data: fund });
  }

  console.log('✅ Seed завершён. Пароль для всех демо-пользователей: Password123!');
}

main()
  .catch((error) => {
    console.error('❌ Ошибка seed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
