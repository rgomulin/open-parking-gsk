import type { PersonFlags, UserRole } from './roles';
import type { BankPayment, StatementCandidate } from './bankStatement';
import type { GskDocumentCategory } from './schemas/governance';
import type { AdCategory, TicketCategory, TicketStatus, VehicleBlockReason } from './schemas/portal';
import type {
  MaintenanceCategory,
  MaintenanceLogStatus,
  MaintenanceSchedule,
  ViolationCategory,
  ViolationStatus,
} from './schemas/security';
import type { QuorumResult } from './quorum';

export interface AuthUser {
  id: string;
  phone: string | null;
  email: string | null;
  fullName: string;
  role: UserRole;
  isMember: boolean;
  isOwnerNonMember: boolean;
  isStaff: boolean;
  egrnDetails: string | null;
  pdnConsentAt: string | null;
  createdAt: string;
  spots?: Array<{
    id: string;
    number: string;
    level: string | null;
    areaSqm: string;
  }>;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface FlashCallChallenge {
  /** Идентификатор запроса: передаётся обратно при подтверждении кода. */
  requestId: string;
  expiresInSeconds: number;
  /** Номер «входящего» вызова в эмуляции; последние 4 цифры — код. */
  incomingPhone?: string;
  /** Эмуляция: реальный шлюз звонков-сбросов не используется. */
  emulated?: boolean;
}

export interface PortalSummary {
  spots: number;
  totalAreaSqm: number;
  openTickets: number;
  unpaidInvoices: number;
  activePolls: number;
  unreadNotifications: number;
  meters: number;
}

/** Пакет доказательств созыва и согласования заседания правления. */
export interface BoardMeetingEvidencePackage {
  generatedAt: string;
  disclaimer: string;
  meeting: {
    id: string;
    title: string;
    agenda: string;
    status: string;
    createdAt: string;
    createdBy: string;
    proposedAt: string | null;
    consensusDate: string | null;
    agreedAt: string | null;
    scheduledAt: string | null;
    place: string | null;
    heldAt: string | null;
    secretary: string | null;
  };
  documents: Array<{
    title: string;
    fileUrl: string;
    uploadedBy: string;
    createdAt: string;
  }>;
  participants: Array<{
    fullName: string;
    role: string;
    flags: PersonFlags;
    response: {
      type: 'CONFIRM' | 'PROPOSE_DATE';
      agreedToAt: string | null;
      proposedAt: string | null;
      comment: string | null;
      createdAt: string;
    } | null;
  }>;
  protocolText: string;
}

export interface ApiError {
  statusCode: number;
  message: string | string[];
}

// ==================== СЧЁТЧИКИ (СПРИНТ 2) ====================

export interface MeterReadingView {
  id: string;
  period: string;
  /** Decimal(10, 2) приходит из Prisma строкой, чтобы не терять точность. */
  valueT1: string;
  valueT2: string | null;
  /** Ключ объекта в локальном MinIO (наружу отдаётся photoUrl). */
  photoKey: string | null;
  photoUrl: string | null;
  submittedAt: string;
  isManual: boolean;
  submittedBy: string | null;
  note: string | null;
}

export interface MyMeter {
  id: string;
  serialNumber: string;
  isTwoTariff: boolean;
  spot: { id: string; number: string };
  readings: MeterReadingView[];
  lastReading: MeterReadingView | null;
  /** Показание за текущий календарный месяц, если уже сдано. */
  currentReading: MeterReadingView | null;
  /** Последнее показание до текущего месяца — основа для проверки и подсказки. */
  previousReading: MeterReadingView | null;
}

export interface PublicMeterSettings {
  requireMeterPhoto: boolean;
  meterSubmissionDeadlineDay: number;
  electricityT1Kopecks: number;
  electricityT2Kopecks: number;
}

export interface MeterEditability {
  period: string;
  editable: boolean;
  /** Право роли править данные после срока сдачи (до оплаты квитанции). */
  canOverride: boolean;
  invoicePaid: boolean;
  photoDeletable: boolean;
  reason: string | null;
}

export interface AdminInvoiceRow {
  id: string;
  period: string;
  spotNumber: string;
  ownerName: string;
  baseFeeKopecks: number;
  electricityKopecks: number;
  targetFeeKopecks: number;
  totalKopecks: number;
  status: 'UNPAID' | 'VERIFYING' | 'PAID' | 'OVERDUE';
  paidAt: string | null;
  purposeText: string;
}

export interface AdminInvoiceSummary {
  totalKopecks: number;
  paidKopecks: number;
  unpaidKopecks: number;
  count: number;
  paidCount: number;
  unpaidCount: number;
}

export type MeterReportStatus = 'ALL' | 'SUBMITTED' | 'MISSING';

export interface MeterReportRow {
  meterId: string;
  spotNumber: string;
  ownerName: string;
  serialNumber: string;
  isTwoTariff: boolean;
  previous: { period: string | null; valueT1: string | null; valueT2: string | null };
  current: {
    readingId: string | null;
    valueT1: string | null;
    valueT2: string | null;
    submittedAt: string | null;
    photoKey: string | null;
    photoUrl: string | null;
    isManual: boolean;
    note: string | null;
  };
  consumptionT1: string | null;
  consumptionT2: string | null;
  status: 'SUBMITTED' | 'MISSING';
}

export interface MeterReport {
  period: string;
  canEdit: boolean;
  summary: { total: number; submitted: number; missing: number };
  rows: MeterReportRow[];
}

export interface BallotPreview {
  spotId: string;
  ownerId: string;
  weight: number;
  canonical: string;
  hash: string;
}

/** Пакет доказательств для протокола общего собрания (338-ФЗ, ст. 19). */
/** Обезличенный пакет для обычного пайщика: итоги + только его бюллетени. */
export interface MemberEvidencePackage {
  generatedAt: string;
  disclaimer: string;
  poll: {
    id: string;
    title: string;
    voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
    status: string;
    startsAt: string;
    endsAt: string;
  };
  questions: Array<{
    id: string;
    text: string;
    options: Array<{
      id: string;
      text: string;
      voteCount: number;
      weight: number;
    }>;
  }>;
  quorum: {
    totalWeight: number;
    votedWeight: number;
    quorumPercent: number;
    reached: boolean;
  };
  myBallots: Array<{
    voteId: string;
    votedAt: string;
    questionText: string;
    optionText: string;
    spotNumber: string;
    weight: number;
    ballotHash: string;
    ballotCanonical: string;
    signature: string;
    certificate: string;
    signerName: string | null;
    isVerified: boolean;
    verificationMode: 'MOCK' | 'REAL';
    verifiedAt: string;
  }>;
  protocolText: string;
}

export interface EvidencePackage {
  generatedAt: string;
  disclaimer: string;
  poll: {
    id: string;
    title: string;
    voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
    quorumPercent: number;
    status: string;
    startsAt: string;
    endsAt: string;
  };
  questions: Array<{
    id: string;
    text: string;
    options: Array<{ id: string; text: string }>;
  }>;
  quorum: {
    totalWeight: number;
    votedWeight: number;
    quorumPercent: number;
    reached: boolean;
  };
  ballots: Array<{
    voteId: string;
    votedAt: string;
    questionText: string;
    optionText: string;
    spotNumber: string;
    ownerName: string;
    voterName: string;
    weight: number;
    ballotHash: string;
    ballotCanonical: string;
    signature: string;
    certificate: string;
    timestampToken: string | null;
    signerName: string | null;
    signerSnils: string | null;
    method: string;
    verificationMode: 'MOCK' | 'REAL';
    isVerified: boolean;
    verifiedAt: string;
  }>;
  audit: Array<{
    id: string;
    action: string;
    detail: string | null;
    ballotHash: string | null;
    ipAddress: string | null;
    createdAt: string;
  }>;
  protocolText: string;
}

// ---------------------------------------------------------------------------
// Спринт 3: начисления, квитанции ГОСТ Р 56042-2014 и целевые фонды
// ---------------------------------------------------------------------------

/** Банковские реквизиты ГСК для блока реквизитов рядом с QR-кодом. */
export interface BankRequisites {
  name: string;
  inn: string;
  kpp: string | null;
  /** Расчётный счёт (PersonalAcc в строке ГОСТ Р 56042-2014). */
  account: string;
  bankName: string;
  bik: string;
  corrAccount: string;
}

export interface InvoiceConsumption {
  consumptionT1: number;
  consumptionT2: number;
  hasReadings: boolean;
}

/** Квитанция пайщика с детализацией и готовой строкой ГОСТ-QR. */
export interface PortalInvoiceView {
  id: string;
  period: string;
  spotNumber: string;
  ownerName: string;
  baseFeeKopecks: number;
  targetFeeKopecks: number;
  electricityKopecks: number;
  totalKopecks: number;
  purposeText: string;
  status: 'UNPAID' | 'VERIFYING' | 'PAID' | 'OVERDUE';
  paidAt: string | null;
  /** Срок оплаты из SystemSettings.invoiceDueDay, ISO «YYYY-MM-DD». */
  dueDate: string;
  qrString: string | null;
  requisites: BankRequisites | null;
  consumption: InvoiceConsumption;
}

export interface InvoiceGenerationResult {
  period: string;
  created: number;
  updated: number;
  skipped: number;
  spotsWithoutReadings: number;
  rows: AdminInvoiceRow[];
}

export interface StatementPreview {
  payments: BankPayment[];
  matches: Array<{
    payment: BankPayment;
    candidates: StatementCandidate[];
  }>;
  appliedExternalIds: string[];
}

export interface StatementApplyResult {
  applied: number;
  skipped: number;
}

export interface TargetFundView {
  id: string;
  title: string;
  description: string | null;
  goalKopecks: number;
  raisedKopecks: number;
  progressPercent: number;
  isActive: boolean;
  createdAt: string;
  /** Реквизиты ГСК для QR целевого взноса. */
  requisites: BankRequisites | null;
  /** QR на оставшуюся сумму сбора (если сбор ещё открыт). */
  qrString?: string;
}

// ---------------------------------------------------------------------------
// Спринт 4: документы ГСК, доверенности и голосования по 338-ФЗ
// ---------------------------------------------------------------------------

/** Документ ГСК: в БД лежит ключ MinIO, наружу отдаётся подписанная ссылка. */
export interface GskDocumentView {
  id: string;
  title: string;
  category: GskDocumentCategory;
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  publishedAt: string;
  url: string | null;
}

/** Доверенность на внешнего представителя (гостевая ссылка /proxy-vote/:token). */
export interface ProxyDocumentView {
  id: string;
  principalId: string;
  principalName: string;
  /** Номера мест доверителя — нужны правлению для проверки. */
  spotNumbers: string[];
  agentFullName: string;
  token: string;
  /** Относительная ссылка, которую собственник копирует и отправляет представителю. */
  link: string;
  fileKey: string;
  /** Подписанная ссылка MinIO на скан (только для участников и правления). */
  url: string | null;
  validUntil: string;
  isApproved: boolean;
  isRevoked: boolean;
  rejectionReason: string | null;
  accessCount: number;
  firstAccessedAt: string | null;
  lastAccessedAt: string | null;
  lastAccessIp: string | null;
  /** Проголосовал ли представитель по этой доверенности. */
  hasVoted: boolean;
  createdAt: string;
  /** true — ссылка активна: не отозвана, не истекла. */
  isActive: boolean;
}

export interface PortalProxyList {
  items: ProxyDocumentView[];
}

/** Безопасный DTO, отдаваемый по гостевой ссылке (без финансов и ПДн доверителя). */
export interface ProxyVoteAccess {
  principalName: string;
  spots: Array<{
    spotId: string;
    number: string;
    areaSqm: number;
    weight: number;
  }>;
  polls: Array<{
    id: string;
    title: string;
    description: string | null;
    voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
    status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
    startsAt: string;
    endsAt: string;
    quorumPercent: number;
    questions: Array<{
      id: string;
      text: string;
      options: Array<{ id: string; text: string }>;
    }>;
    /** Уже учтённые голоса по местам доверителя. */
    voted: Array<{ questionId: string; spotId: string }>;
  }>;
}

export interface ProxyVoteResult {
  count: number;
  message: string;
}

/** Собрание в панели управления (question/option включены). */
export interface PollAdminView {
  id: string;
  title: string;
  description: string | null;
  voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
  quorumPercent: string;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  startsAt: string;
  endsAt: string;
  questions: Array<{
    id: string;
    text: string;
    order: number;
    options: Array<{ id: string; text: string }>;
  }>;
}

/** Место, за которое пользователь может голосовать: своё или по доверенности. */
export interface BallotSpot {
  spotId: string;
  spotNumber: string;
  areaSqm: number;
  ownerId: string;
  ownerName: string;
  ownerIsMember: boolean;
  ownerIsOwnerNonMember: boolean;
  proxyId: string | null;
  /** Номер доверенности для протокола (короткий идентификатор). */
  proxyNumber: string | null;
  isMine: boolean;
  weight: number;
  /** Вопросы, по которым это место уже проголосовало. */
  votedQuestionIds: string[];
}

/** Итоги собрания: кворум и распределение голосов по каждому вопросу. */
export interface PollResultsView {
  pollId: string;
  title: string;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
  startsAt: string;
  endsAt: string;
  quorumPercent: number;
  voteWeightMode: 'BY_AREA' | 'BY_SPOT';
  quorum: QuorumResult;
  questions: Array<{
    id: string;
    text: string;
    options: Array<{
      id: string;
      text: string;
      voteCount: number;
      weight: number;
      percent: number;
    }>;
  }>;
  eligibleSpotCount: number;
  votedSpotCount: number;
}

/** Строка реестра решений собрания (Excel + печатный протокол). */
export interface PollRegistryRow {
  spotNumber: string;
  areaSqm: number;
  ownerName: string;
  ownerStatus: 'Член ГСК' | 'Собственник-нечлен';
  rightDocument: string;
  voterName: string | null;
  proxyNumber: string | null;
  decisions: string[];
  totalWeight: number;
  votedAt: string | null;
  ipAddress: string | null;
}

export interface PollRegistry {
  poll: PollResultsView;
  gskName: string;
  rows: PollRegistryRow[];
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// Спринт 5: заявки, доска объявлений и экстренная связь по госномеру
// ---------------------------------------------------------------------------

/** Заявка пайщика: photoKeys — ключи MinIO, photoUrls — подписанные ссылки. */
export interface TicketView {
  id: string;
  userId: string;
  category: TicketCategory;
  description: string;
  status: TicketStatus;
  adminComment: string | null;
  photoKeys: string[];
  photoUrls: string[];
  spotId: string | null;
  spot: { number: string } | null;
  user: { fullName: string };
  createdAt: string;
  updatedAt: string;
}

export interface AdView {
  id: string;
  userId: string;
  category: AdCategory;
  title: string;
  description: string;
  priceText: string | null;
  contactInfo: string;
  isActive: boolean;
  createdAt: string;
  user: { fullName: string };
}

export interface VehicleView {
  id: string;
  /** Канонический формат: заглавная кириллица без пробелов. */
  plateNumber: string;
  model: string | null;
  createdAt: string;
}

export interface TicketPhotoUploadResult {
  keys: string[];
}

/**
 * Ответ «Мешает выехать» намеренно обезличен: никаких ФИО, телефонов, email
 * и номеров мест владельца (152-ФЗ). Уведомление отправляется только на бэкенде.
 */
export interface NotifyBlockResult {
  found: boolean;
  notified: boolean;
  message: string;
}

/**
 * Обращение в журнале руководства. Данные доступны только ADMIN/CHAIRMAN/BOARD_MEMBER:
 * инициатору поиска они не отдаются (152-ФЗ), но для разбора конфликтов администрация
 * должна видеть, кто и кому отправил сообщение, и точный текст уведомления.
 */
export interface VehicleAlertView {
  id: string;
  plateNumber: string;
  reason: VehicleBlockReason;
  /** Свободный текст (до 500 знаков) или null для предустановленной причины. */
  message: string | null;
  replyRequested: boolean;
  /** Имя и телефон отправителя, только если он сам пожелал обратную связь. */
  senderName: string | null;
  senderPhone: string | null;
  /** Аккаунт отправителя в системе. */
  fromUser: { fullName: string; phone: string | null };
  /** Владелец автомобиля, которому ушло уведомление. */
  toUser: { fullName: string; phone: string | null };
  /** Точный текст уведомления для восстановления переписки. */
  notificationBody: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Спринт 7: журнал обходов, нарушения и предупреждения о блокировке
// ---------------------------------------------------------------------------

/** Пункт чек-листа обхода. */
export interface MaintenanceCheckItemView {
  id: string;
  label: string;
  sortOrder: number;
}

/** Чек-лист ППР: schedule задаёт периодичность, items — что именно проверить. */
export interface MaintenanceTaskView {
  id: string;
  title: string;
  category: MaintenanceCategory;
  schedule: MaintenanceSchedule;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  items: MaintenanceCheckItemView[];
}

/** Результат обхода: photoKeys — ключи MinIO, photoUrls — подписанные ссылки. */
export interface MaintenanceLogView {
  id: string;
  taskId: string;
  taskTitle: string;
  performerId: string;
  performerName: string;
  status: MaintenanceLogStatus;
  comment: string | null;
  checkResults: Array<{
    itemId: string;
    label: string;
    status: MaintenanceLogStatus;
    comment: string | null;
  }>;
  photoKeys: string[];
  photoUrls: string[];
  createdTicketId: string | null;
  completedAt: string;
}

/**
 * Нарушение в служебном журнале (ОХРАНА/ПРАВЛЕНИЕ). В портальном варианте
 * поля reporter/approver и чужие данные не отдаются (152-ФЗ).
 */
export interface ViolationView {
  id: string;
  category: ViolationCategory;
  spotId: string | null;
  spotNumber: string | null;
  /** Канонический формат: заглавная кириллица без пробелов. */
  plateNumber: string | null;
  description: string;
  status: ViolationStatus;
  photoKeys: string[];
  photoUrls: string[];
  reporterId: string | null;
  reporterName: string | null;
  approverId: string | null;
  approverName: string | null;
  deadlineAt: string | null;
  decisionComment: string | null;
  resolutionComment: string | null;
  resolutionPhotoKeys: string[];
  resolutionPhotoUrls: string[];
  /** true, когда срок истёк без устранения (подсветка для будущей СКУД). */
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Баннер в кабинете пайщика: только его нарушение и только нужные ему поля. */
export interface PortalViolationView {
  id: string;
  category: ViolationCategory;
  description: string;
  status: ViolationStatus;
  deadlineAt: string | null;
  decisionComment: string | null;
  photoUrls: string[];
  resolutionPhotoUrls: string[];
  isBlocked: boolean;
  createdAt: string;
}

export interface MaintenanceUploadResult {
  keys: string[];
}

