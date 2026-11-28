import type { NotificationType, PersonFlags } from '@gsk/shared';

export type { NotificationPreferenceView } from '@gsk/shared';

/** Статус привязки MAX: сам chat_id на frontend не отдаётся. */
export interface MaxBindingStatus {
  isBound: boolean;
}

export interface BoardMeeting {
  id: string;
  title: string;
  agenda: string;
  status: 'SCHEDULING' | 'AGREED' | 'SCHEDULED' | 'HELD' | 'CANCELLED';
  proposedAt: string | null;
  currentCandidateAt: string | null;
  consensusDate: string | null;
  scheduledAt: string | null;
  place: string | null;
  agreedAt: string | null;
  heldAt: string | null;
  respondedCount: number;
  participantCount: number;
  agreedCount: number;
  createdAt: string;
  createdById: string;
  createdBy: { fullName: string };
  secretaryId: string | null;
  secretary: { fullName: string } | null;
  documents: Array<{
    id: string;
    title: string;
    fileUrl: string;
    uploadedById: string;
    uploadedBy: { fullName: string };
    createdAt: string;
  }>;
  participants: Array<{
    userId: string;
    user: { fullName: string; role: string };
  }>;
  responses: Array<{
    id: string;
    userId: string;
    type: 'CONFIRM' | 'PROPOSE_DATE';
    agreedToAt: string | null;
    proposedAt: string | null;
    comment: string | null;
    createdAt: string;
    user: { fullName: string };
  }>;
}

export interface Spot {
  id: string;
  number: string;
  level: string | null;
  areaSqm: string;
  owner?: { fullName: string } & PersonFlags;
}

export interface MeterReading {
  id: string;
  period: string;
  valueT1: string;
  valueT2: string | null;
}

export interface Meter {
  id: string;
  serialNumber: string;
  isTwoTariff: boolean;
  spot: { number: string };
  readings: MeterReading[];
}

export interface Invoice {
  id: string;
  period: string;
  baseFeeKopecks: number;
  electricityKopecks: number;
  totalKopecks: number;
  status: 'UNPAID' | 'VERIFYING' | 'PAID' | 'OVERDUE';
  purposeText: string;
  qrString: string | null;
  spot: { number: string };
}

export interface PollOption {
  id: string;
  text: string;
}

export interface PollQuestion {
  id: string;
  text: string;
  order: number;
  options: PollOption[];
}

export interface Poll {
  id: string;
  title: string;
  description: string | null;
  voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY';
  quorumPercent: string;
  status: string;
  startsAt: string;
  endsAt: string;
  questions: PollQuestion[];
  _count: { votes: number };
  hasVoted?: boolean;
}

export interface Ticket {
  id: string;
  userId: string;
  category: string;
  description: string;
  status: 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
  adminComment: string | null;
  photoKeys: string[];
  photoUrls: string[];
  createdAt: string;
  updatedAt: string;
  user: { fullName: string };
  spot: { number: string } | null;
}

export interface Ad {
  id: string;
  userId: string;
  category: string;
  title: string;
  description: string;
  priceText: string | null;
  contactInfo: string;
  isActive: boolean;
  createdAt: string;
  user: { fullName: string };
}

export interface Vehicle {
  id: string;
  plateNumber: string;
  model: string | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface RegistryUser {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: 'USER' | 'BOARD_MEMBER' | 'CHAIRMAN' | 'ACCOUNTANT' | 'ADMIN' | 'SECURITY';
  isMember: boolean;
  isOwnerNonMember: boolean;
  isStaff: boolean;
  egrnDetails: string | null;
  isActive: boolean;
  pdnConsentAt: string | null;
  _count: { spots: number };
}

export interface SystemSettings {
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
}

export interface ProxyDoc {
  id: string;
  fileUrl: string;
  validUntil: string;
  isApproved: boolean;
  principal: { fullName: string } & PersonFlags;
  agent: { fullName: string };
}

export interface GskDoc {
  id: string;
  title: string;
  category: string;
  fileUrl: string;
  publishedAt: string;
}

export interface MeterSummary {
  id: string;
  serialNumber: string;
  spot: { number: string; owner: { fullName: string } };
  readings: MeterReading[];
}
