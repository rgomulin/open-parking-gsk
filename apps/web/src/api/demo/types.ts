import type { AuthUser, NotificationPreferenceView, ProxyDocumentView } from '@gsk/shared';
import type { BoardMeeting } from '../../types';

/** Демо-пользователь: те же поля, что отдаёт /auth/me, плюс локальный пароль. */
export interface DemoUser extends AuthUser {
  password: string;
}

export interface DemoSpot {
  id: string;
  number: string;
  level: string | null;
  areaSqm: string;
  ownerId: string;
}

export interface DemoMeter {
  id: string;
  serialNumber: string;
  isTwoTariff: boolean;
  spotId: string;
}

export interface DemoReading {
  id: string;
  meterId: string;
  period: string;
  valueT1: string;
  valueT2: string | null;
  photoKey: string | null;
  submittedAt: string;
  isManual: boolean;
  submittedBy: string | null;
  note: string | null;
}

/** Все суммы — целые копейки, как и в бэкенде. */
export interface DemoInvoice {
  id: string;
  period: string;
  spotId: string;
  baseFeeKopecks: number;
  electricityKopecks: number;
  targetFeeKopecks: number;
  totalKopecks: number;
  purposeText: string;
  status: 'UNPAID' | 'VERIFYING' | 'PAID' | 'OVERDUE';
  paidAt: string | null;
  consumptionT1: number;
  consumptionT2: number;
  hasReadings: boolean;
}

export interface DemoFund {
  id: string;
  title: string;
  description: string | null;
  goalKopecks: number;
  raisedKopecks: number;
  isActive: boolean;
  createdAt: string;
}

export interface DemoQuestion {
  id: string;
  text: string;
  order: number;
  options: Array<{ id: string; text: string }>;
}

export interface DemoPoll {
  id: string;
  title: string;
  description: string | null;
  voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
  quorumPercent: string;
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  startsAt: string;
  endsAt: string;
  createdAt: string;
  questions: DemoQuestion[];
}

export interface DemoVote {
  id: string;
  pollId: string;
  questionId: string;
  optionId: string;
  spotId: string;
  ownerId: string;
  voterId: string | null;
  proxyId: string | null;
  weight: number;
  ballotHash: string;
  ballotCanonical: string;
  signature: string;
  certificate: string;
  signerName: string | null;
  createdAt: string;
  ipAddress: string | null;
  method: string;
}

export interface DemoDocument {
  id: string;
  title: string;
  category: 'CHARTER' | 'BUDGET' | 'PROTOCOL' | 'OTHER';
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number | null;
  publishedAt: string;
}

export interface DemoTicket {
  id: string;
  userId: string;
  spotId: string | null;
  category: string;
  description: string;
  status: 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
  adminComment: string | null;
  photoKeys: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DemoAd {
  id: string;
  userId: string;
  category: string;
  title: string;
  description: string;
  priceText: string | null;
  contactInfo: string;
  isActive: boolean;
  createdAt: string;
}

export interface DemoVehicle {
  id: string;
  userId: string;
  plateNumber: string;
  model: string | null;
  createdAt: string;
}

/** Журнал обращений по авто: данные владельца нужны только привилегированному журналу. */
export interface DemoAlert {
  id: string;
  plateNumber: string;
  reason: string;
  message: string | null;
  replyRequested: boolean;
  senderName: string | null;
  senderPhone: string | null;
  fromUserId: string;
  toUserId: string;
  notificationBody: string | null;
  createdAt: string;
}

export interface DemoNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Настройки уведомлений хранятся отдельно для каждого демо-пользователя. */
export type DemoNotificationPreference = NotificationPreferenceView;

/** Имитация привязки MAX: только флаг, никакого chat_id в демо-состоянии. */
export interface DemoMaxBinding {
  isBound: boolean;
  boundAt: string | null;
}

export interface DemoPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// ---------------------- СПРИНТ 7: ОБХОДЫ И НАРУШЕНИЯ ----------------------

export interface DemoMaintenanceCheckItem {
  id: string;
  label: string;
  sortOrder: number;
}

export interface DemoMaintenanceTask {
  id: string;
  title: string;
  category: string;
  schedule: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  items: DemoMaintenanceCheckItem[];
}

export interface DemoMaintenanceLog {
  id: string;
  taskId: string;
  performerId: string;
  status: string;
  comment: string | null;
  checkResults: Array<{ itemId: string; status: string; comment: string | null }>;
  photoKeys: string[];
  createdTicketId: string | null;
  completedAt: string;
}

export interface DemoViolation {
  id: string;
  category: string;
  spotId: string | null;
  plateNumber: string | null;
  description: string;
  photoKeys: string[];
  status: string;
  reporterId: string;
  approverId: string | null;
  deadlineAt: string | null;
  decisionComment: string | null;
  resolutionComment: string | null;
  resolutionPhotoKeys: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DemoSettings {
  id: number;
  gskName: string;
  inn: string;
  kpp: string | null;
  bankAccount: string;
  bankName: string;
  bik: string;
  corrAccount: string;
  feeCalcMode: 'PER_SQM' | 'FIXED_PER_SPOT' | 'HYBRID';
  voteWeightMode: 'BY_AREA' | 'BY_SPOT';
  baseTariffKopecks: number;
  fixedPartKopecks: number;
  electricityT1Kopecks: number;
  electricityT2Kopecks: number;
  requireMeterPhoto: boolean;
  meterSubmissionDeadlineDay: number;
  invoiceDueDay: number;
  updatedAt: string;
}

export interface DemoState {
  version: number;
  users: DemoUser[];
  spots: DemoSpot[];
  meters: DemoMeter[];
  readings: DemoReading[];
  invoices: DemoInvoice[];
  funds: DemoFund[];
  polls: DemoPoll[];
  votes: DemoVote[];
  proxies: ProxyDocumentView[];
  documents: DemoDocument[];
  tickets: DemoTicket[];
  ads: DemoAd[];
  vehicles: DemoVehicle[];
  alerts: DemoAlert[];
  maintenanceTasks: DemoMaintenanceTask[];
  maintenanceLogs: DemoMaintenanceLog[];
  violations: DemoViolation[];
  notifications: DemoNotification[];
  notificationPreferences: DemoNotificationPreference[];
  maxBindings: Record<string, DemoMaxBinding>;
  pushSubscriptions: Record<string, DemoPushSubscription[]>;
  meetings: BoardMeeting[];
  settings: DemoSettings;
}
