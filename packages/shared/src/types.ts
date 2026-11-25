import type { UserRole } from './roles';

export interface AuthUser {
  id: string;
  phone: string | null;
  email: string | null;
  fullName: string;
  role: UserRole;
  isMember: boolean;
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
  /** requestId нужен только для сопоставления запроса в логах разработки. */
  requestId: string;
  expiresInSeconds: number;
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

export interface ApiError {
  statusCode: number;
  message: string | string[];
}
