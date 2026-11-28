import { calcFeeKopecks, UserRole } from '@gsk/shared';
import type { ProxyDocumentView } from '@gsk/shared';
import type { BoardMeeting } from '../../types';
import { DEMO_PASSWORD } from './flag';
import type {
  DemoAd,
  DemoAlert,
  DemoDocument,
  DemoFund,
  DemoInvoice,
  DemoMaintenanceLog,
  DemoMaintenanceTask,
  DemoMaxBinding,
  DemoMeter,
  DemoNotification,
  DemoNotificationPreference,
  DemoPoll,
  DemoReading,
  DemoSettings,
  DemoSpot,
  DemoState,
  DemoTicket,
  DemoUser,
  DemoViolation,
  DemoVehicle,
  DemoVote,
} from './types';

// Версия увеличена в Спринте 8: добавились настройки уведомлений, MAX и Web Push.
export const DEMO_STATE_VERSION = 3;

/** Набор заведомо вымышленных реквизитов: реальных ПДн и банковских счетов здесь нет. */
export const DEMO_BANK = {
  // Имена полей совместимы и с SystemSettings, и с buildPaymentQR из @gsk/shared.
  gskName: 'ГСК «Учебный паркинг»',
  name: 'ГСК «Учебный паркинг»',
  inn: '0000000000',
  kpp: '000000001',
  bankAccount: '00000000000000000001',
  account: '00000000000000000001',
  bankName: 'Демо-Банк (тестовый)',
  bik: '000000000',
  corrAccount: '00000000000000000002',
};

/** Встроенная заглушка вместо MinIO: фото и сканы никогда не уходят в сеть. */
function svgDataUrl(label: string, color: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">` +
    `<rect width="640" height="360" fill="#eef2ff"/>` +
    `<rect x="24" y="24" width="592" height="312" rx="24" fill="#ffffff" stroke="${color}" stroke-width="4"/>` +
    `<circle cx="120" cy="180" r="54" fill="${color}" opacity="0.15"/>` +
    `<text x="210" y="175" font-family="Arial,sans-serif" font-size="34" fill="#0f172a">DEMO</text>` +
    `<text x="210" y="220" font-family="Arial,sans-serif" font-size="20" fill="#475569">${label}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const demoPhotoUrl = (): string => svgDataUrl('METER PHOTO', '#2563eb');
export const demoScanUrl = (): string => svgDataUrl('SCAN / DOCUMENT', '#7c3aed');

/** Смещение периода YYYY-MM на несколько месяцев. */
function shiftPeriod(period: string, months: number): string {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function readingId(meterId: string, period: string): string {
  return `r-${meterId}-${period}`;
}

/**
 * Полностью вымышленные данные. ФИО построены из слов «Примеров/Образцова/Тестовый»,
 * телефоны — из несуществующего кода +7 000, почта — на зарезервированном домене .invalid,
 * адреса и банковские реквизиты — демонстрационные.
 */
export function createInitialState(): DemoState {
  const period = new Date().toISOString().slice(0, 7);
  const previous = shiftPeriod(period, -1);
  const twoBack = shiftPeriod(period, -2);

  const users: DemoUser[] = [
    {
      id: 'u-admin', phone: '+70000000001', email: 'admin@demo.invalid',
      fullName: 'Примеров Иван Примерович (администратор)', role: UserRole.ADMIN,
      isMember: true, isOwnerNonMember: false, isStaff: false,
      egrnDetails: 'Выписка ЕГРН № DEMO-000001 от 01.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-30), createdAt: daysFromNow(-120), password: DEMO_PASSWORD,
    },
    {
      id: 'u-board', phone: '+70000000002', email: 'board@demo.invalid',
      fullName: 'Образцова Мария Примеровна (правление)', role: UserRole.BOARD_MEMBER,
      isMember: true, isOwnerNonMember: false, isStaff: false,
      egrnDetails: 'Выписка ЕГРН № DEMO-000002 от 02.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-28), createdAt: daysFromNow(-120), password: DEMO_PASSWORD,
    },
    {
      id: 'u-security', phone: '+70000000003', email: 'security@demo.invalid',
      fullName: 'Охранников Сидор Примерович (охрана)', role: UserRole.SECURITY,
      isMember: false, isOwnerNonMember: false, isStaff: true, egrnDetails: null,
      pdnConsentAt: daysFromNow(-27), createdAt: daysFromNow(-120), password: DEMO_PASSWORD,
    },
    {
      id: 'u-member', phone: '+70000000004', email: 'member@demo.invalid',
      fullName: 'Членов Илья Примерович', role: UserRole.USER,
      isMember: true, isOwnerNonMember: false, isStaff: false,
      egrnDetails: 'Выписка ЕГРН № DEMO-000004 от 04.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-26), createdAt: daysFromNow(-119), password: DEMO_PASSWORD,
    },
    {
      id: 'u-member-no-egrn', phone: '+70000000005', email: 'member2@demo.invalid',
      fullName: 'Членов Ольга Примеровна', role: UserRole.USER,
      isMember: true, isOwnerNonMember: false, isStaff: false, egrnDetails: null,
      pdnConsentAt: daysFromNow(-25), createdAt: daysFromNow(-119), password: DEMO_PASSWORD,
    },
    {
      id: 'u-owner', phone: '+70000000006', email: 'owner@demo.invalid',
      fullName: 'Собственников Егор Примерович', role: UserRole.USER,
      isMember: false, isOwnerNonMember: true, isStaff: false,
      egrnDetails: 'Выписка ЕГРН № DEMO-000006 от 06.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-24), createdAt: daysFromNow(-119), password: DEMO_PASSWORD,
    },
    {
      id: 'u-chairman', phone: '+70000000007', email: 'chairman@demo.invalid',
      fullName: 'Председателов Пётр Примерович (председатель)', role: UserRole.CHAIRMAN,
      isMember: true, isOwnerNonMember: false, isStaff: false,
      egrnDetails: 'Выписка ЕГРН № DEMO-000007 от 07.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-23), createdAt: daysFromNow(-119), password: DEMO_PASSWORD,
    },
    {
      id: 'u-accountant', phone: '+70000000008', email: 'accountant@demo.invalid',
      fullName: 'Бухгалтерова Анна Примеровна (бухгалтер)', role: UserRole.ACCOUNTANT,
      isMember: false, isOwnerNonMember: true, isStaff: true,
      egrnDetails: 'Выписка ЕГРН № DEMO-000008 от 08.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-22), createdAt: daysFromNow(-119), password: DEMO_PASSWORD,
    },
    {
      id: 'u-staff-owner', phone: '+70000000009', email: 'staff-owner@demo.invalid',
      fullName: 'Штатов Гавриил Примерович (сотрудник-собственник)', role: UserRole.USER,
      isMember: false, isOwnerNonMember: true, isStaff: true, egrnDetails: null,
      pdnConsentAt: daysFromNow(-21), createdAt: daysFromNow(-118), password: DEMO_PASSWORD,
    },
    {
      id: 'u-staff-member', phone: '+70000000010', email: 'staff-member@demo.invalid',
      fullName: 'Штатов Дарья Примеровна (сотрудник-член)', role: UserRole.USER,
      isMember: true, isOwnerNonMember: false, isStaff: true,
      egrnDetails: 'Выписка ЕГРН № DEMO-000010 от 10.01.2024 (вымышленная)',
      pdnConsentAt: daysFromNow(-20), createdAt: daysFromNow(-118), password: DEMO_PASSWORD,
    },
  ];

  const spots: DemoSpot[] = [
    { id: 's-a101', number: 'A-101', level: '-1', areaSqm: '14.5', ownerId: 'u-chairman' },
    { id: 's-a102', number: 'A-102', level: '-1', areaSqm: '16.2', ownerId: 'u-member' },
    { id: 's-a103', number: 'A-103', level: '-1', areaSqm: '15.1', ownerId: 'u-owner' },
    { id: 's-b205', number: 'B-205', level: '-2', areaSqm: '13.8', ownerId: 'u-member-no-egrn' },
    { id: 's-b206', number: 'B-206', level: '-2', areaSqm: '18.0', ownerId: 'u-admin' },
    { id: 's-c301', number: 'C-301', level: '-3', areaSqm: '16.5', ownerId: 'u-board' },
    { id: 's-c302', number: 'C-302', level: '-3', areaSqm: '15.0', ownerId: 'u-staff-owner' },
    { id: 's-c303', number: 'C-303', level: '-3', areaSqm: '17.2', ownerId: 'u-staff-member' },
    { id: 's-c304', number: 'C-304', level: '-3', areaSqm: '16.0', ownerId: 'u-accountant' },
  ];

  const meters: DemoMeter[] = spots.map((spot) => ({
    id: `m-${spot.id.slice(2)}`,
    serialNumber: `DEMO-${spot.number}`,
    isTwoTariff: ['s-a102', 's-b206', 's-c301'].includes(spot.id),
    spotId: spot.id,
  }));

  const readings: DemoReading[] = [];
  for (const meter of meters) {
    const twoTariff = meter.isTwoTariff;
    readings.push({
      id: readingId(meter.id, twoBack), meterId: meter.id, period: twoBack,
      valueT1: '900', valueT2: twoTariff ? '430' : null,
      photoKey: null, submittedAt: daysFromNow(-70), isManual: false, submittedBy: null, note: null,
    });
    readings.push({
      id: readingId(meter.id, previous), meterId: meter.id, period: previous,
      valueT1: '1120.5', valueT2: twoTariff ? '560.5' : null,
      photoKey: meter.id === 'm-a102' ? 'demo-photo-a102' : null,
      submittedAt: daysFromNow(-40), isManual: false, submittedBy: null, note: null,
    });
  }
  // Два места уже сдали показания за текущий месяц — в ведомости есть и «Сдали», и «Не сдали».
  for (const meter of meters.filter((item) => ['m-a101', 'm-c301'].includes(item.id))) {
    readings.push({
      id: readingId(meter.id, period), meterId: meter.id, period,
      valueT1: '1280', valueT2: meter.isTwoTariff ? '640' : null,
      photoKey: null, submittedAt: daysFromNow(-2), isManual: false, submittedBy: null, note: null,
    });
  }

  const settings: DemoSettings = {
    id: 1, ...DEMO_BANK, feeCalcMode: 'PER_SQM', voteWeightMode: 'BY_AREA',
    baseTariffKopecks: 15_000, fixedPartKopecks: 0,
    electricityT1Kopecks: 380, electricityT2Kopecks: 210,
    requireMeterPhoto: false, meterSubmissionDeadlineDay: 10, invoiceDueDay: 10,
    updatedAt: daysFromNow(-10),
  };

  const invoices: DemoInvoice[] = spots.map((spot) => {
    const owner = users.find((user) => user.id === spot.ownerId)!;
    const meter = meters.find((item) => item.spotId === spot.id)!;
    const current = readings.find((item) => item.meterId === meter.id && item.period === period);
    const prev = readings.find((item) => item.meterId === meter.id && item.period === previous);
    const consumptionT1 = current && prev ? Number(current.valueT1) - Number(prev.valueT1) : 0;
    const consumptionT2 = current?.valueT2 && prev?.valueT2
      ? Number(current.valueT2) - Number(prev.valueT2) : 0;
    const electricityKopecks = Math.round(consumptionT1 * settings.electricityT1Kopecks) +
      Math.round(consumptionT2 * settings.electricityT2Kopecks);
    const baseFeeKopecks = calcFeeKopecks(settings, Number(spot.areaSqm), electricityKopecks);
    const status: DemoInvoice['status'] =
      spot.id === 's-a101' ? 'PAID' : spot.id === 's-a103' ? 'VERIFYING' : 'UNPAID';
    return {
      id: `inv-${spot.id.slice(2)}-${period}`, period, spotId: spot.id,
      baseFeeKopecks: baseFeeKopecks - electricityKopecks, electricityKopecks,
      targetFeeKopecks: 0, totalKopecks: baseFeeKopecks,
      purposeText: `${owner.isMember ? 'Членский взнос' : 'Плата за содержание общего имущества'} и оплата э/э за ${period}, место №${spot.number}, ${owner.fullName}`,
      status, paidAt: status === 'PAID' ? daysFromNow(-3) : null,
      consumptionT1, consumptionT2, hasReadings: Boolean(current),
    };
  });
  // Квитанция за прошлый месяц — чтобы история в кабинете не была пустой.
  for (const spot of spots.slice(0, 4)) {
    const owner = users.find((user) => user.id === spot.ownerId)!;
    const base = calcFeeKopecks(settings, Number(spot.areaSqm));
    invoices.push({
      id: `inv-${spot.id.slice(2)}-${previous}`, period: previous, spotId: spot.id,
      baseFeeKopecks: base, electricityKopecks: 760, targetFeeKopecks: 0,
      totalKopecks: base + 760,
      purposeText: `${owner.isMember ? 'Членский взнос' : 'Плата за содержание общего имущества'} и оплата э/э за ${previous}, место №${spot.number}, ${owner.fullName}`,
      status: 'PAID', paidAt: daysFromNow(-40), consumptionT1: 20, consumptionT2: 0, hasReadings: true,
    });
  }

  const funds: DemoFund[] = [
    {
      id: 'fund-cameras', title: 'Видеонаблюдение паркинга',
      description: 'Камеры на въезде и на каждом уровне — вымышленный целевой сбор для демо.',
      goalKopecks: 1_500_000, raisedKopecks: 450_000, isActive: true, createdAt: daysFromNow(-40),
    },
    {
      id: 'fund-gate', title: 'Замена въездных ворот',
      description: 'Капитальный ремонт ворот и системы контроля доступа.',
      goalKopecks: 3_000_000, raisedKopecks: 1_800_000, isActive: true, createdAt: daysFromNow(-60),
    },
  ];

  const questionsFor = (prefix: string, texts: string[]): DemoPoll['questions'] =>
    texts.map((text, index) => ({
      id: `${prefix}-q${index + 1}`, text, order: index + 1,
      options: [
        { id: `${prefix}-q${index + 1}-yes`, text: 'За' },
        { id: `${prefix}-q${index + 1}-no`, text: 'Против' },
        { id: `${prefix}-q${index + 1}-abstain`, text: 'Воздержался' },
      ],
    }));

  const polls: DemoPoll[] = [
    {
      id: 'poll-board', title: 'Выборы членов правления',
      description: 'Внутренний вопрос ГСК: голосуют только члены кооператива (338-ФЗ).',
      voterScope: 'MEMBERS_ONLY', quorumPercent: '50.01', status: 'ACTIVE',
      startsAt: daysFromNow(-4), endsAt: daysFromNow(5), createdAt: daysFromNow(-5),
      questions: questionsFor('poll-board', ['Переизбрать правление в текущем составе?']),
    },
    {
      id: 'poll-budget', title: 'Утверждение сметы на текущий год',
      description: 'Общее имущество и смета — голосуют все собственники (338-ФЗ).',
      voterScope: 'ALL_OWNERS', quorumPercent: '50.01', status: 'ACTIVE',
      startsAt: daysFromNow(-6), endsAt: daysFromNow(8), createdAt: daysFromNow(-7),
      questions: questionsFor('poll-budget', [
        'Утвердить смету доходов и расходов?',
        'Установить целевой взнос на видеонаблюдение?',
      ]),
    },
    {
      id: 'poll-closed', title: 'Отчёт правления за прошлый год',
      description: 'Завершённое собрание: итоги доступны для просмотра.',
      voterScope: 'ALL_OWNERS', quorumPercent: '50.01', status: 'CLOSED',
      startsAt: daysFromNow(-90), endsAt: daysFromNow(-80), createdAt: daysFromNow(-95),
      questions: questionsFor('poll-closed', ['Принять отчёт правления?']),
    },
  ];

  // Частично заполненный кворум: итоги видны сразу, но меняются при новом голосе.
  const votes: DemoVote[] = [
    { pollId: 'poll-budget', questionId: 'poll-budget-q1', optionId: 'poll-budget-q1-yes', spotId: 's-c301' },
    { pollId: 'poll-budget', questionId: 'poll-budget-q2', optionId: 'poll-budget-q2-yes', spotId: 's-c301' },
    { pollId: 'poll-budget', questionId: 'poll-budget-q1', optionId: 'poll-budget-q1-yes', spotId: 's-a101' },
    { pollId: 'poll-board', questionId: 'poll-board-q1', optionId: 'poll-board-q1-yes', spotId: 's-c301' },
  ].map((vote, index) => {
    const spot = spots.find((item) => item.id === vote.spotId)!;
    return {
      ...vote,
      id: `vote-${index + 1}`,
      ownerId: spot.ownerId,
      voterId: spot.ownerId,
      proxyId: null,
      weight: Number(spot.areaSqm),
      ballotHash: `demo-hash-${index + 1}`,
      ballotCanonical: 'DEMO|BALLOT|CANONICAL',
      signature: 'DEMO-MOCK-SIGNATURE',
      certificate: 'MOCK-CERT',
      signerName: users.find((user) => user.id === spot.ownerId)?.fullName ?? null,
      createdAt: daysFromNow(-index),
      ipAddress: '127.0.0.1',
      method: 'MOCK',
    };
  });

  const proxies: ProxyDocumentView[] = [
    {
      id: 'proxy-demo-active', principalId: 'u-member', principalName: users[3].fullName,
      spotNumbers: ['A-102'], agentFullName: 'Тестовый Представитель',
      token: 'demo-proxy-token-2026', link: '/proxy-vote/demo-proxy-token-2026',
      fileKey: 'demo://proxies/active', url: demoScanUrl(),
      validUntil: daysFromNow(20), isApproved: true, isRevoked: false, rejectionReason: null,
      accessCount: 2, firstAccessedAt: daysFromNow(-2), lastAccessedAt: daysFromNow(-1),
      lastAccessIp: '127.0.0.1', hasVoted: false, createdAt: daysFromNow(-5), isActive: true,
    },
    {
      id: 'proxy-demo-pending', principalId: 'u-owner', principalName: users[5].fullName,
      spotNumbers: ['A-103'], agentFullName: 'Проверяемый Представитель',
      token: 'demo-proxy-token-review', link: '/proxy-vote/demo-proxy-token-review',
      fileKey: 'demo://proxies/pending', url: demoScanUrl(),
      validUntil: daysFromNow(15), isApproved: false, isRevoked: false, rejectionReason: null,
      accessCount: 0, firstAccessedAt: null, lastAccessedAt: null, lastAccessIp: null,
      hasVoted: false, createdAt: daysFromNow(-1), isActive: true,
    },
  ];

  const documents: DemoDocument[] = [
    {
      id: 'doc-charter', title: 'Устав ГСК (демонстрационный)', category: 'CHARTER',
      fileKey: 'demo://documents/charter', fileName: 'ustav-demo.pdf',
      mimeType: 'application/pdf', sizeBytes: 12_345, publishedAt: daysFromNow(-60),
    },
    {
      id: 'doc-budget', title: 'Смета доходов и расходов (демо)', category: 'BUDGET',
      fileKey: 'demo://documents/budget', fileName: 'smeta-demo.pdf',
      mimeType: 'application/pdf', sizeBytes: 23_456, publishedAt: daysFromNow(-40),
    },
    {
      id: 'doc-protocol', title: 'Протокол общего собрания (демо)', category: 'PROTOCOL',
      fileKey: 'demo://documents/protocol', fileName: 'protocol-demo.pdf',
      mimeType: 'application/pdf', sizeBytes: 34_567, publishedAt: daysFromNow(-20),
    },
  ];

  const tickets: DemoTicket[] = [
    {
      id: 'ticket-gates', userId: 'u-member', spotId: 's-a102', category: 'GATES',
      description: 'Шлагбаум на въезде не открывается с пульта (вымышленная заявка).',
      status: 'NEW', adminComment: null, photoKeys: ['demo-photo-gates'],
      createdAt: daysFromNow(-1), updatedAt: daysFromNow(-1),
    },
    {
      id: 'ticket-light', userId: 'u-owner', spotId: 's-a103', category: 'ELECTRICITY',
      description: 'Не горит освещение на третьем уровне у парковочного места.',
      status: 'IN_PROGRESS', adminComment: 'Передано обслуживающей организации (демо).',
      photoKeys: [], createdAt: daysFromNow(-3), updatedAt: daysFromNow(-2),
    },
    {
      id: 'ticket-clean', userId: 'u-member-no-egrn', spotId: 's-b205', category: 'CLEANING',
      description: 'Нужна уборка около лифтового холла.',
      status: 'RESOLVED', adminComment: 'Убрано (демо).', photoKeys: [],
      createdAt: daysFromNow(-8), updatedAt: daysFromNow(-7),
    },
    {
      id: 'ticket-maintenance', userId: 'u-security', spotId: null, category: 'MAINTENANCE',
      description: 'Обход охраны: Пожарные шкафы и датчики (демо). Пломба на огнетушителе нарушена.',
      status: 'NEW', adminComment: null, photoKeys: ['demo-maintenance-photo'],
      createdAt: daysFromNow(-2), updatedAt: daysFromNow(-2),
    },
  ];

  const ads: DemoAd[] = [
    {
      id: 'ad-rent', userId: 'u-member', category: 'RENT_OUT', title: 'Сдам место A-102 (демо)',
      description: 'Вымышленное объявление: сдам машино-место на первом уровне.',
      priceText: '5 000 ₽/мес', contactInfo: 'через личный кабинет', isActive: true,
      createdAt: daysFromNow(-2),
    },
    {
      id: 'ad-buy', userId: 'u-owner', category: 'BUY', title: 'Куплю место на -2 уровне (демо)',
      description: 'Рассмотрю вымышленные предложения по покупке машино-места.',
      priceText: null, contactInfo: 'через личный кабинет', isActive: true, createdAt: daysFromNow(-4),
    },
    {
      id: 'ad-lost', userId: 'u-board', category: 'LOST_FOUND', title: 'Нашли ключи (демо)',
      description: 'Ключи с брелоком найдены у въезда. Забрать у охраны.',
      priceText: null, contactInfo: 'пост охраны', isActive: true, createdAt: daysFromNow(-1),
    },
  ];

  // Вымышленные номера из спецификации Спринта 6.
  const vehicles: DemoVehicle[] = [
    {
      id: 'veh-1', userId: 'u-member', plateNumber: 'А111АА178', model: 'Демо-авто «Седан»',
      createdAt: daysFromNow(-60),
    },
    {
      id: 'veh-2', userId: 'u-owner', plateNumber: 'В222ВВ198', model: 'Демо-авто «Универсал»',
      createdAt: daysFromNow(-50),
    },
    {
      id: 'veh-3', userId: 'u-admin', plateNumber: 'С333СС777', model: 'Демо-авто «Внедорожник»',
      createdAt: daysFromNow(-30),
    },
  ];

  const alerts: DemoAlert[] = [
    {
      id: 'alert-1', plateNumber: 'А111АА178', reason: 'BLOCK_EXIT', message: null,
      replyRequested: true, senderName: 'Тестовый Отправитель', senderPhone: '+70000000099',
      fromUserId: 'u-admin', toUserId: 'u-member',
      notificationBody: 'Авто А111АА178 перекрыло выезд. Обратная связь: Тестовый Отправитель, +70000000099',
      createdAt: daysFromNow(-1),
    },
  ];

  const maintenanceTasks: DemoMaintenanceTask[] = [
    {
      id: 'mt-gates', title: 'Ворота и шлагбаумы (демо)', category: 'GATES', schedule: 'DAILY',
      description: 'Проверка въездной группы и пульта охраны.', isActive: true, sortOrder: 0,
      items: [
        { id: 'mci-1', label: 'Шлагбаум открывается и закрывается', sortOrder: 0 },
        { id: 'mci-2', label: 'Пульт и домофон работают', sortOrder: 1 },
        { id: 'mci-3', label: 'Нет посторонних на въезде', sortOrder: 2 },
      ],
    },
    {
      id: 'mt-fire', title: 'Пожарные шкафы и датчики (демо)', category: 'FIRE', schedule: 'WEEKLY',
      description: 'Проверка средств пожаротушения и сигнализации.', isActive: true, sortOrder: 1,
      items: [
        { id: 'mci-4', label: 'Пломбы на огнетушителях целы', sortOrder: 0 },
        { id: 'mci-5', label: 'Датчики дыма активны', sortOrder: 1 },
        { id: 'mci-6', label: 'Подъезд к шкафу свободен', sortOrder: 2 },
      ],
    },
    {
      id: 'mt-drain', title: 'Дренаж и насосы (демо)', category: 'DRAINAGE', schedule: 'WEEKLY',
      description: 'Контроль уровня воды и работы насосов.', isActive: true, sortOrder: 2,
      items: [
        { id: 'mci-7', label: 'Приямок чистый', sortOrder: 0 },
        { id: 'mci-8', label: 'Насос включается', sortOrder: 1 },
      ],
    },
  ];

  const maintenanceLogs: DemoMaintenanceLog[] = [
    {
      id: 'ml-1', taskId: 'mt-gates', performerId: 'u-security', status: 'OK',
      comment: 'Всё в порядке.',
      checkResults: [
        { itemId: 'mci-1', status: 'OK', comment: null },
        { itemId: 'mci-2', status: 'OK', comment: null },
        { itemId: 'mci-3', status: 'OK', comment: null },
      ],
      photoKeys: ['demo-maintenance-photo'], createdTicketId: null, completedAt: daysFromNow(-1),
    },
    {
      id: 'ml-2', taskId: 'mt-fire', performerId: 'u-security', status: 'ISSUE_FOUND',
      comment: 'Пломба на огнетушителе нарушена, создана заявка «Обход охраны».',
      checkResults: [
        { itemId: 'mci-4', status: 'ISSUE_FOUND', comment: 'Пломба нарушена' },
        { itemId: 'mci-5', status: 'OK', comment: null },
        { itemId: 'mci-6', status: 'OK', comment: null },
      ],
      photoKeys: ['demo-maintenance-photo'], createdTicketId: 'ticket-maintenance',
      completedAt: daysFromNow(-2),
    },
  ];

  const violations: DemoViolation[] = [
    {
      id: 'viol-1', category: 'STORAGE', spotId: 's-a102', plateNumber: null,
      description: 'Вымышленное нарушение: в проезде сложены покрышки и канистры.',
      photoKeys: ['demo-violation-photo'], status: 'PENDING_APPROVAL',
      reporterId: 'u-security', approverId: null, deadlineAt: null, decisionComment: null,
      resolutionComment: null, resolutionPhotoKeys: [],
      createdAt: daysFromNow(0), updatedAt: daysFromNow(0),
    },
    {
      id: 'viol-2', category: 'CROSSING_LINE', spotId: 's-a102', plateNumber: null,
      description: 'Вымышленное нарушение: автомобиль заехал за разметку и перекрыл проход.',
      photoKeys: ['demo-violation-photo'], status: 'WARNING_ACTIVE',
      reporterId: 'u-security', approverId: 'u-chairman', deadlineAt: daysFromNow(2),
      decisionComment: 'Устранить до указанного срока.',
      resolutionComment: null, resolutionPhotoKeys: [],
      createdAt: daysFromNow(-1), updatedAt: daysFromNow(-1),
    },
    {
      id: 'viol-3', category: 'UNAUTHORIZED_CHARGING', spotId: null, plateNumber: 'А111АА178',
      description: 'Вымышленное нарушение: от общей сети подключён удлинитель для зарядки.',
      photoKeys: ['demo-violation-photo'], status: 'BLOCKED',
      reporterId: 'u-security', approverId: 'u-chairman', deadlineAt: daysFromNow(-1),
      decisionComment: 'Срок истёк, проезд помечен как приостановленный.',
      resolutionComment: null, resolutionPhotoKeys: [],
      createdAt: daysFromNow(-6), updatedAt: daysFromNow(-1),
    },
  ];

  const notifications: DemoNotification[] = [
    {
      id: 'n-1', userId: 'u-admin', type: 'INVOICE', title: 'Квитанция отправлена на проверку',
      body: 'Членов Илья Примерович сообщил об оплате квитанции. Проверьте статус.',
      link: '/admin/finance', isRead: false, createdAt: daysFromNow(-1),
    },
    {
      id: 'n-2', userId: 'u-admin', type: 'PROXY', title: 'Новая доверенность на проверку',
      body: 'Собственников Егор Примерович выдал доверенность. Проверьте скан.',
      link: '/admin/proxies', isRead: false, createdAt: daysFromNow(-1),
    },
    {
      id: 'n-3', userId: 'u-member', type: 'TICKET', title: 'Статус заявки изменён',
      body: 'Заявка по воротам взята в работу.', link: '/tickets',
      isRead: false, createdAt: daysFromNow(-2),
    },
    {
      id: 'n-violation', userId: 'u-member', type: 'VIOLATION', title: 'Предупреждение о нарушении',
      body: 'У машино-места A-102 зафиксировано вымышленное нарушение. Проверьте раздел «Нарушения».',
      link: '/violations', isRead: false, createdAt: daysFromNow(-1),
    },
  ];

  const notificationPreferences: DemoNotificationPreference[] = users.map((user) => ({
    userId: user.id,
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
  }));

  const maxBindings: Record<string, DemoMaxBinding> = Object.fromEntries(
    users.map((user) => [user.id, { isBound: false, boundAt: null }]),
  );
  const pushSubscriptions: Record<string, []> = {};

  const meetings: BoardMeeting[] = [
    {
      id: 'meeting-1', title: 'Заседание правления (демо)',
      agenda: 'Обсуждение сметы и подготовка собрания.',
      status: 'SCHEDULING', proposedAt: daysFromNow(3), currentCandidateAt: daysFromNow(3),
      consensusDate: null, scheduledAt: null, place: null, agreedAt: null, heldAt: null,
      respondedCount: 1, participantCount: 3, agreedCount: 1, createdAt: daysFromNow(-3),
      createdById: 'u-chairman', createdBy: { fullName: users[6].fullName },
      secretaryId: null, secretary: null, documents: [],
      participants: ['u-board', 'u-admin'].map((id) => ({
        userId: id,
        user: { fullName: users.find((user) => user.id === id)!.fullName, role: users.find((user) => user.id === id)!.role },
      })),
      responses: [],
    },
  ];

  return {
    version: DEMO_STATE_VERSION, users, spots, meters, readings, invoices, funds, polls,
    votes, proxies, documents, tickets, ads, vehicles, alerts, maintenanceTasks, maintenanceLogs,
    violations, notifications, notificationPreferences, maxBindings, pushSubscriptions,
    meetings, settings,
  };
}
