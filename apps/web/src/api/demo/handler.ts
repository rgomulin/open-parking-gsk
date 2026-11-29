import {
  calcElectricityKopecks,
  calcFeeKopecks,
  canNotify,
  NotificationChannel,
  normalizePlateNumber,
  parseRegistryRows,
  registryImportRowSchema,
  UserRole,
} from '@gsk/shared';
import type { NotificationPreferenceView, NotificationType } from '@gsk/shared';
import type { BoardMeeting } from '../../types';
import { emitNotificationSignal } from '../../utils/notificationEvents';
import { demoPhotoUrl, demoScanUrl } from './data';
import { DEMO_PASSWORD } from './flag';
import { xlsxBlob, pdfBlob } from './exportBlob';
import { demoHash, demoId, getDemoState, saveDemoState } from './store';
import * as XLSX from 'xlsx';
import type {
  DemoAlert,
  DemoInvoice,
  DemoMeter,
  DemoNotification,
  DemoNotificationPreference,
  DemoPoll,
  DemoReading,
  DemoState,
  DemoUser,
  DemoVote,
} from './types';
import {
  adminInvoiceRow,
  ballotPreview,
  ballotSpots,
  documentView,
  evidencePackage,
  expireDemoViolations,
  fundView,
  invoiceSummary,
  meetingEvidence,
  maintenanceLogView,
  maintenanceTaskView,
  meetingPendingCount,
  meterEditability,
  meterReport,
  meterView,
  notificationView,
  pollAdminView,
  pollResults,
  pollView,
  portalInvoice,
  portalSpot,
  portalViolationView,
  proxyListView,
  proxyVoteAccess,
  publicUser,
  spotsOfUser,
  spotById,
  ticketView,
  userById,
  validateReading,
  vehicleView,
  violationView,
} from './views';

export interface DemoResult {
  status: number;
  body?: unknown;
  blob?: Blob;
}

interface DemoRequest {
  method?: string;
  body?: unknown;
  token?: string | null;
}

class DemoHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Эмуляция звонка-сброса живёт только в памяти страницы, как и остальное демо. */
interface DemoFlashChallenge {
  phone: string;
  code: string;
  requestId: string;
  incomingPhone: string;
  expiresAt: number;
}

const flashChallenges = new Map<string, DemoFlashChallenge>();
const flashByPhone = new Map<string, string>();
const FLASH_TTL_MS = 60 * 1000;

function ensure(condition: unknown, message: string, status = 400, code?: string): void {
  if (!condition) throw new DemoHttpError(status, message, code);
}

const ok = (body: unknown): DemoResult => ({ status: 200, body });
const created = (body: unknown): DemoResult => ({ status: 201, body });
const noContent = (): DemoResult => ({ status: 204 });

function objectBody(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' && !(body instanceof FormData)
    ? (body as Record<string, unknown>)
    : {};
}

function formValue(body: unknown, key: string): string {
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const value = body.get(key);
    return value === null ? '' : String(value);
  }
  return String(objectBody(body)[key] ?? '');
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function number(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function currentUser(state: DemoState, token: string | null | undefined): DemoUser | null {
  if (!token?.startsWith('demo:')) return null;
  return userById(state, token.slice(5)) ?? null;
}

function requireUser(state: DemoState, token: string | null | undefined): DemoUser {
  const user = currentUser(state, token);
  ensure(user, 'Демо-сессия не найдена. Войдите снова.', 401);
  return user!;
}

function requireRole(user: DemoUser, roles: string[]): void {
  ensure(roles.includes(user.role), 'Недостаточно прав для демо-раздела.', 403);
}

const PANEL_ROLES = ['ADMIN', 'CHAIRMAN', 'ACCOUNTANT', 'BOARD_MEMBER'];
const FINANCE_ROLES = ['ADMIN', 'CHAIRMAN', 'ACCOUNTANT'];
const GOVERNANCE_ROLES = ['ADMIN', 'CHAIRMAN', 'BOARD_MEMBER'];
const MAINTENANCE_VIEWER_ROLES = ['ADMIN', 'CHAIRMAN', 'BOARD_MEMBER'];
const ALERT_VIEWER_ROLES = ['ADMIN', 'CHAIRMAN', 'BOARD_MEMBER'];
const OWNER_ROLES = ['USER', 'BOARD_MEMBER', 'CHAIRMAN', 'ADMIN', 'ACCOUNTANT'];

function notify(
  state: DemoState,
  userId: string,
  type: string,
  title: string,
  body: string,
  link: string | null,
): void {
  const notification: DemoNotification = {
    id: demoId('n'), userId, type, title, body, link,
    isRead: false, createdAt: new Date().toISOString(),
  };
  // Как и на бэкенде: запись в «колокольчик» — только при включённом IN_APP;
  // доставка в MAX/Web Push не зависит от IN_APP, но учитывает флаги события.
  const preference = state.notificationPreferences.find((item) => item.userId === userId);
  const notificationType = type as NotificationType;
  const inApp = canNotify(preference, notificationType, NotificationChannel.IN_APP);
  const max = canNotify(preference, notificationType, NotificationChannel.MAX);
  const webPush = canNotify(preference, notificationType, NotificationChannel.WEB_PUSH);
  if (!inApp && !max && !webPush) return;
  if (inApp) state.notifications.push(notification);
  // Обезличенный сигнал для «колокольчика» и мока MAX (никаких ПДн в передаче).
  if (activeDemoUserId === userId) {
    emitNotificationSignal({ id: notification.id, type, title });
  }
}

function defaultNotificationPreference(userId: string): DemoNotificationPreference {
  return {
    userId,
    remindMeters: true, remindInvoices: true, remindPolls: true,
    notifyTickets: true, notifyVehicleBlock: true, notifyViolations: true, notifyProxy: true,
    channelInApp: true, channelMax: true, channelWebPush: true,
  };
}

/** Идентификатор вошедшего демо-пользователя для текущего запроса. */
let activeDemoUserId: string | null = null;

function preferenceFor(state: DemoState, userId: string): DemoNotificationPreference {
  return state.notificationPreferences.find((item) => item.userId === userId)
    ?? defaultNotificationPreference(userId);
}

function preferenceView(preference: DemoNotificationPreference): NotificationPreferenceView {
  return { ...preference };
}

/** В демо нет реального VAPID-ключа: публичная заглушка используется только локально. */
const DEMO_VAPID_PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9JxGkM7wN6fE5TgH7sI5Jw0rN3dPqLuK0mZgqXhV9pF2eS4tY6bC8dA';

/** Демо-загрузка фото: ключи генерируются локально, файлы никуда не уходят. */
function uploadedPhotoKeys(body: unknown, prefix: string): string[] {
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    return body.getAll('photos').map((_file, index) => `${prefix}-${Date.now()}-${index}`);
  }
  const keys = objectBody(body).photoKeys;
  return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string') : [];
}

function recomputeInvoice(state: DemoState, meter: DemoMeter, period: string): void {
  const spot = spotById(state, meter.spotId);
  const invoice = state.invoices.find(
    (item) => item.spotId === meter.spotId && item.period === period && item.status !== 'PAID',
  );
  if (!spot || !invoice) return;
  const readings = state.readings
    .filter((item) => item.meterId === meter.id && item.period <= period)
    .sort((left, right) => right.period.localeCompare(left.period));
  const current = readings.find((item) => item.period === period);
  const previous = readings.find((item) => item.period < period);
  const electricity = calcElectricityKopecks({
    valueT1: current ? Number(current.valueT1) : 0,
    valueT2: current?.valueT2 ? Number(current.valueT2) : null,
    previousT1: previous ? Number(previous.valueT1) : null,
    previousT2: previous?.valueT2 ? Number(previous.valueT2) : null,
    isTwoTariff: meter.isTwoTariff,
    tariffT1Kopecks: state.settings.electricityT1Kopecks,
    tariffT2Kopecks: state.settings.electricityT2Kopecks,
  });
  const baseFeeKopecks = calcFeeKopecks(state.settings, Number(spot.areaSqm));
  invoice.baseFeeKopecks = baseFeeKopecks;
  invoice.electricityKopecks = electricity.totalKopecks;
  invoice.totalKopecks = baseFeeKopecks + electricity.totalKopecks + invoice.targetFeeKopecks;
  invoice.consumptionT1 = electricity.consumptionT1;
  invoice.consumptionT2 = electricity.consumptionT2;
  invoice.hasReadings = electricity.hasReadings;
}

function upsertReading(state: DemoState, meter: DemoMeter, body: Record<string, unknown>): void {
  const period = text(body.period);
  const valueT1 = number(body.valueT1);
  const valueT2 = body.valueT2 === null || body.valueT2 === undefined || body.valueT2 === ''
    ? null : number(body.valueT2);
  const photoKey = typeof body.photoKey === 'string' && body.photoKey ? body.photoKey : null;
  const issues = validateReading(state, meter, { period, valueT1, valueT2, photoKey });
  ensure(issues.length === 0, issues.join('; '));

  const existing = state.readings.find(
    (reading) => reading.meterId === meter.id && reading.period === period,
  );
  if (existing) {
    existing.valueT1 = String(valueT1);
    existing.valueT2 = valueT2 === null ? null : String(valueT2);
    existing.photoKey = photoKey;
    existing.submittedAt = new Date().toISOString();
  } else {
    const reading: DemoReading = {
      id: demoId('r'), meterId: meter.id, period, valueT1: String(valueT1),
      valueT2: valueT2 === null ? null : String(valueT2), photoKey,
      submittedAt: new Date().toISOString(), isManual: false, submittedBy: null, note: null,
    };
    state.readings.push(reading);
  }
  recomputeInvoice(state, meter, period);
}

function createInvoice(state: DemoState, spotId: string, period: string): DemoInvoice {
  const spot = spotById(state, spotId)!;
  const owner = userById(state, spot.ownerId)!;
  const baseFeeKopecks = calcFeeKopecks(state.settings, Number(spot.areaSqm));
  return {
    id: demoId('inv'), period, spotId, baseFeeKopecks, electricityKopecks: 0,
    targetFeeKopecks: 0, totalKopecks: baseFeeKopecks,
    purposeText: `${owner.isMember ? 'Членский взнос' : 'Плата за содержание общего имущества'} и оплата э/э за ${period}, место №${spot.number}, ${owner.fullName}`,
    status: 'UNPAID', paidAt: null, consumptionT1: 0, consumptionT2: 0, hasReadings: false,
  };
}

function castVote(
  state: DemoState,
  vote: Omit<DemoVote, 'id' | 'createdAt' | 'ballotHash' | 'ballotCanonical' | 'signature' | 'certificate' | 'ipAddress' | 'method' | 'signerName'> & {
    signerName?: string | null;
  },
): DemoVote {
  const canonical = [
    'GSK-BALLOT-v1', vote.pollId, vote.questionId, vote.optionId, vote.spotId,
    vote.ownerId, vote.voterId ?? 'proxy', vote.weight.toFixed(2),
  ].join('|');
  const full: DemoVote = {
    ...vote, id: demoId('vote'), createdAt: new Date().toISOString(),
    ballotHash: demoHash(canonical), ballotCanonical: canonical,
    signature: 'DEMO-MOCK-SIGNATURE', certificate: 'MOCK-CERT',
    signerName: vote.signerName ?? null,
    ipAddress: '127.0.0.1', method: 'MOCK',
  };
  state.votes.push(full);
  return full;
}

function proxyAlertResult(state: DemoState, body: Record<string, unknown>, fromUser: DemoUser) {
  const plateNumber = normalizePlateNumber(text(body.plateNumber));
  const reason = text(body.reason, 'BLOCK_EXIT');
  const message = text(body.message) || null;
  ensure(plateNumber.length > 0, 'Укажите госномер автомобиля.');
  if (reason === 'FREE_TEXT') ensure(Boolean(message?.trim()), 'Введите текст обращения.');
  ensure(!message || message.length <= 500, 'Текст обращения не длиннее 500 знаков.');

  const vehicle = state.vehicles.find((item) => item.plateNumber === plateNumber);
  const last = state.alerts
    .filter((item) => item.plateNumber === plateNumber && item.fromUserId === fromUser.id)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
  const spam = last && Date.now() - new Date(last.createdAt).getTime() < 10 * 60_000;

  if (vehicle && !spam) {
    const toUser = userById(state, vehicle.userId)!;
    const replyRequested = body.replyRequested === true;
    const senderName = replyRequested ? text(body.senderName) : null;
    const senderPhone = replyRequested ? text(body.senderPhone) : null;
    if (replyRequested) {
      ensure(Boolean(senderName) && Boolean(senderPhone), 'Укажите имя и телефон для обратной связи.');
    }
    const reasonText: Record<string, string> = {
      BLOCK_EXIT: 'перекрыл выезд', ALARM: 'сработала сигнализация',
      WINDOW_LIGHTS: 'открыто окно или горят фары', FREE_TEXT: message ?? '',
    };
    const notificationBody = `Авто ${plateNumber} ${reasonText[reason] ?? reason}${message ? `. ${message}` : ''}${replyRequested ? ` Обратная связь: ${senderName}, ${senderPhone}` : ''}`;
    const alert: DemoAlert = {
      id: demoId('alert'), plateNumber, reason, message, replyRequested,
      senderName, senderPhone, fromUserId: fromUser.id, toUserId: toUser.id,
      notificationBody, createdAt: new Date().toISOString(),
    };
    state.alerts.push(alert);
    notify(state, toUser.id, 'VEHICLE_BLOCK', 'Сообщение по вашему авто', notificationBody, '/vehicles');
    return {
      found: true, notified: true,
      message: 'Владельцу авто отправлено уведомление. Его личные данные не раскрываются.',
    };
  }
  if (spam) {
    return { found: true, notified: false, message: 'Уведомление уже отправлялось менее 10 минут назад.' };
  }
  return { found: false, notified: false, message: 'Авто с таким номером в демо-базе не найдено.' };
}

/** Единая точка перехвата: возвращает результат, который оборачивается в Response. */
export async function handleDemoRequest(path: string, options: DemoRequest): Promise<DemoResult> {
  const state = getDemoState();
  activeDemoUserId = currentUser(state, options.token)?.id ?? null;
  try {
    const [pathname, query = ''] = path.split('?');
    const segments = pathname.split('/').filter(Boolean);
    const params = new URLSearchParams(query);
    const method = options.method ?? 'GET';
    const body = options.body;
    const dto = objectBody(body);
    const user = currentUser(state, options.token);

    // ---------------- АВТОРИЗАЦИЯ ----------------
    if (pathname === '/auth/login/phone' || pathname === '/auth/login/email') {
      const identity = pathname.endsWith('phone') ? text(dto.phone) : text(dto.email);
      const found = state.users.find((item) =>
        pathname.endsWith('phone') ? item.phone === identity : item.email === identity,
      );
      ensure(found && text(dto.password) === found.password, 'Неверные учётные данные или пароль.', 401);
      if (user && text(dto.password) !== user.password) {
        throw new DemoHttpError(401, 'Неверные учётные данные или пароль.');
      }
      saveDemoState(state);
      return created({ accessToken: `demo:${found!.id}`, user: publicUser(found!) });
    }
    if (pathname === '/auth/flash-call/request') {
      const phone = text(dto.phone);
      const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      const middle = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
      const incomingPhone = `+7800${middle}${code}`;
      const requestId = demoId('flash');
      flashChallenges.set(requestId, {
        phone,
        code,
        requestId,
        incomingPhone,
        expiresAt: Date.now() + FLASH_TTL_MS,
      });
      flashByPhone.set(phone, requestId);
      return ok({
        requestId,
        expiresInSeconds: FLASH_TTL_MS / 1000,
        incomingPhone,
        emulated: true,
      });
    }
    if (pathname === '/auth/flash-call/verify') {
      const phone = text(dto.phone);
      const requestId = text(dto.requestId) || flashByPhone.get(phone) || '';
      const challenge = flashChallenges.get(requestId);
      ensure(
        challenge && challenge.phone === phone && challenge.expiresAt >= Date.now(),
        'Код неверный или истёк. Запросите новый вызов.',
        401,
      );
      ensure(
        text(dto.code) === challenge!.code,
        'Неверные последние 4 цифры номера входящего вызова.',
        401,
      );
      flashChallenges.delete(requestId);
      if (flashByPhone.get(phone) === requestId) flashByPhone.delete(phone);
      const found = state.users.find((item) => item.phone === phone);
      ensure(found, 'Демо-телефон не найден. Используйте номер из списка быстрого входа.', 404);
      saveDemoState(state);
      return ok({ accessToken: `demo:${found!.id}`, user: publicUser(found!) });
    }
    if (pathname === '/auth/me') {
      const current = requireUser(state, options.token);
      return ok(publicUser(current));
    }
    if (pathname === '/auth/consent') {
      const current = requireUser(state, options.token);
      current.pdnConsentAt = new Date().toISOString();
      saveDemoState(state);
      return ok(publicUser(current));
    }

    // ---------------- ГОСТЕВОЕ ГОЛОСОВАНИЕ ПО ДОВЕРЕННОСТИ ----------------
    if (segments[0] === 'proxy-vote') {
      const token = segments[1] ?? '';
      const proxy = state.proxies.find((item) => item.token === token && !item.isRevoked && item.isActive);
      ensure(proxy, 'Ссылка доверенности недействительна или отозвана.', 404);
      if (segments.length === 2 && method === 'GET') {
        proxy!.accessCount += 1;
        proxy!.lastAccessedAt = new Date().toISOString();
        proxy!.lastAccessIp = '127.0.0.1';
        saveDemoState(state);
        return ok(proxyVoteAccess(state, token));
      }
      if (segments[2] === 'polls' && segments[4] === 'vote' && method === 'POST') {
        const poll = state.polls.find((item) => item.id === segments[3] && item.status === 'ACTIVE');
        ensure(poll, 'Голосование недоступно.', 404);
        const answers = Array.isArray(dto.answers) ? dto.answers : [];
        let count = 0;
        for (const raw of answers) {
          const answer = objectBody(raw);
          const spotId = text(answer.spotId);
          const questionId = text(answer.questionId);
          const optionId = text(answer.optionId);
          ensure(spotsOfUser(state, proxy!.principalId).some((spot) => spot.id === spotId), 'Место недоступно по доверенности.', 403);
          ensure(poll!.questions.some((question) => question.id === questionId), 'Вопрос не найден.', 404);
          ensure(poll!.questions.some((question) => question.options.some((option) => option.id === optionId)), 'Вариант ответа не найден.', 404);
          ensure(!state.votes.some((vote) => vote.pollId === poll!.id && vote.questionId === questionId && vote.spotId === spotId), 'Голос по этому месту уже подан.', 409);
          const spot = spotById(state, spotId)!;
          const weight = Number(spot.areaSqm);
          castVote(state, {
            pollId: poll!.id, questionId, optionId, spotId,
            ownerId: proxy!.principalId, voterId: null, proxyId: proxy!.id, weight,
          });
          count += 1;
        }
        proxy!.hasVoted = count > 0 || proxy!.hasVoted;
        saveDemoState(state);
        return ok({ count, message: 'Голоса по доверенности учтены.' });
      }
    }

    // ---------------- ПОРТАЛ ----------------
    if (segments[0] === 'portal') {
      const current = requireUser(state, options.token);
      const ownSpots = spotsOfUser(state, current.id);

      // Как и в API: администратор видит все места, остальные — только свои.
      const visibleSpots = current.role === UserRole.ADMIN ? state.spots : ownSpots;
      const visibleSpotIds = visibleSpots.map((spot) => spot.id);
      if (pathname === '/portal/summary' && method === 'GET') {
        const canSeeAllTickets = PANEL_ROLES.concat(UserRole.SECURITY).includes(current.role);
        const canVote = current.isMember || current.isOwnerNonMember;
        return ok({
          spots: visibleSpots.length,
          totalAreaSqm: visibleSpots.reduce((sum, spot) => sum + Number(spot.areaSqm), 0),
          openTickets: state.tickets.filter((ticket) =>
            (canSeeAllTickets || ticket.userId === current.id) &&
            ['NEW', 'IN_PROGRESS'].includes(ticket.status),
          ).length,
          unpaidInvoices: state.invoices.filter((invoice) =>
            visibleSpotIds.includes(invoice.spotId) && ['UNPAID', 'OVERDUE'].includes(invoice.status),
          ).length,
          activePolls: canVote
            ? state.polls.filter((poll) => poll.status === 'ACTIVE' &&
                (current.isMember || poll.voterScope === 'ALL_OWNERS')).length
            : 0,
          unreadNotifications: state.notifications.filter((notification) => notification.userId === current.id && !notification.isRead).length,
          meters: state.meters.filter((meter) => visibleSpotIds.includes(meter.spotId)).length,
        });
      }
      if (pathname === '/portal/spots' && method === 'GET') {
        return ok(visibleSpots.map((spot) => portalSpot(state, spot)));
      }
      if (pathname === '/portal/meters/settings' && method === 'GET') {
        return ok({
          requireMeterPhoto: state.settings.requireMeterPhoto,
          meterSubmissionDeadlineDay: state.settings.meterSubmissionDeadlineDay,
          electricityT1Kopecks: state.settings.electricityT1Kopecks,
          electricityT2Kopecks: state.settings.electricityT2Kopecks,
        });
      }
      if (pathname === '/portal/meters' && method === 'GET') {
        return ok(state.meters
          .filter((meter) => visibleSpotIds.includes(meter.spotId))
          .map((meter) => meterView(state, meter)));
      }
      if (segments[1] === 'meters' && segments[3] === 'editability' && method === 'GET') {
        const meter = state.meters.find((item) => item.id === segments[2]);
        ensure(meter, 'Счётчик не найден.', 404);
        return ok(meterEditability(state, meter!, params.get('period') ?? '', current.role));
      }
      if (segments[1] === 'meters' && segments[3] === 'photo' && method === 'POST') {
        const meter = state.meters.find((item) => item.id === segments[2]);
        ensure(meter, 'Счётчик не найден.', 404);
        return created({ photoKey: `demo-photo-${meter!.id}-${Date.now()}` });
      }
      if (segments[1] === 'meters' && segments[3] === 'readings') {
        const meter = state.meters.find((item) => item.id === segments[2]);
        ensure(meter, 'Счётчик не найден.', 404);
        const period = segments[4];
        if (method === 'POST') {
          ensure(ownSpots.some((spot) => spot.id === meter!.spotId), 'Не ваш счётчик.', 403);
          upsertReading(state, meter!, dto);
          saveDemoState(state);
          return created({ ok: true });
        }
        if (method === 'DELETE') {
          const reading = state.readings.find(
            (item) => item.meterId === meter!.id && item.period === period,
          );
          if (reading) reading.photoKey = null;
          saveDemoState(state);
          return noContent();
        }
      }
      if (pathname === '/portal/billing/invoices' && method === 'GET') {
        const invoices = state.invoices
          .filter((invoice) => visibleSpotIds.includes(invoice.spotId))
          .sort((left, right) => right.period.localeCompare(left.period) || left.spotId.localeCompare(right.spotId));
        return ok(invoices.map((invoice) => portalInvoice(state, invoice)));
      }
      if (segments[1] === 'billing' && segments[2] === 'invoices' && segments[4] === 'mark-paid' && method === 'POST') {
        const invoice = state.invoices.find((item) => item.id === segments[3]);
        ensure(invoice, 'Квитанция не найдена.', 404);
        ensure(current.role === UserRole.ADMIN || ownSpots.some((spot) => spot.id === invoice!.spotId), 'Не ваша квитанция.', 403);
        ensure(['UNPAID', 'OVERDUE'].includes(invoice!.status), 'Эту квитанцию нельзя отправить на проверку.');
        invoice!.status = 'VERIFYING';
        const spot = spotById(state, invoice!.spotId)!;
        for (const role of [UserRole.ACCOUNTANT, UserRole.CHAIRMAN, UserRole.ADMIN]) {
          const recipient = state.users.find((item) => item.role === role);
          if (recipient) {
            notify(state, recipient.id, 'INVOICE', 'Квитанция на проверке',
              `${current.fullName} сообщил об оплате за ${invoice!.period}, место ${spot.number}.`,
              '/admin/finance');
          }
        }
        saveDemoState(state);
        return ok({ status: invoice!.status });
      }
      if (pathname === '/portal/billing/funds' && method === 'GET') {
        return ok(state.funds.filter((fund) => fund.isActive).map((fund) => fundView(fund)));
      }
      if (pathname === '/portal/polls' && method === 'GET') {
        if (!OWNER_ROLES.includes(current.role)) return ok([]);
        return ok(state.polls
          .filter((poll) => poll.status !== 'DRAFT')
          .filter((poll) => ownSpots.some((spot) => isEligibleFor(state, spot.id, poll)))
          .map((poll) => pollView(state, poll, current)));
      }
      if (segments[1] === 'polls' && segments[3] === 'ballot-spots' && method === 'GET') {
        const poll = state.polls.find((item) => item.id === segments[2]);
        ensure(poll, 'Собрание не найдено.', 404);
        return ok(ballotSpots(state, poll!, current));
      }
      if (segments[1] === 'polls' && segments[3] === 'ballot' && method === 'GET') {
        const poll = state.polls.find((item) => item.id === segments[2]);
        const preview = poll ? ballotPreview(
          state, poll, params.get('spotId') ?? '', params.get('questionId') ?? '',
          params.get('optionId') ?? '', current,
        ) : null;
        ensure(preview, 'Бюллетень не сформирован.', 404);
        return ok(preview);
      }
      if (segments[1] === 'polls' && segments[3] === 'results' && method === 'GET') {
        const poll = state.polls.find((item) => item.id === segments[2]);
        ensure(poll, 'Собрание не найдено.', 404);
        return ok(pollResults(state, poll!));
      }
      if (segments[1] === 'polls' && segments[3] === 'my-evidence' && method === 'GET') {
        const poll = state.polls.find((item) => item.id === segments[2]);
        ensure(poll, 'Собрание не найдено.', 404);
        return ok(evidencePackage(state, poll!, current.id));
      }
      if (segments[1] === 'polls' && segments[3] === 'votes' && segments[4] === 'batch' && method === 'POST') {
        const poll = state.polls.find((item) => item.id === segments[2] && item.status === 'ACTIVE');
        ensure(poll, 'Голосование недоступно.', 404);
        const votes = Array.isArray(dto.votes) ? dto.votes : [];
        let count = 0;
        for (const raw of votes) {
          const vote = objectBody(raw);
          const spotId = text(vote.spotId);
          const questionId = text(vote.questionId);
          const optionId = text(vote.optionId);
          const available = ballotSpots(state, poll!, current).find((item) => item.spotId === spotId);
          ensure(available, 'Место недоступно для голосования.', 403);
          ensure(poll!.questions.some((question) => question.id === questionId), 'Вопрос не найден.', 404);
          ensure(poll!.questions.some((question) => question.options.some((option) => option.id === optionId)), 'Вариант не найден.', 404);
          ensure(!state.votes.some((item) => item.pollId === poll!.id && item.questionId === questionId && item.spotId === spotId), 'Вы уже проголосовали этим местом.', 409);
          castVote(state, {
            pollId: poll!.id, questionId, optionId, spotId,
            ownerId: available!.ownerId, voterId: current.id, proxyId: available!.proxyId,
            weight: available!.weight,
          });
          count += 1;
        }
        saveDemoState(state);
        return ok({ count, message: `Голосов принято: ${count}.` });
      }
      if (pathname === '/portal/documents' && method === 'GET') {
        return ok(state.documents.map((document) => documentView(document)));
      }
      if (segments[1] === 'documents' && segments[3] === 'url' && method === 'GET') {
        const document = state.documents.find((item) => item.id === segments[2]);
        ensure(document, 'Документ не найден.', 404);
        return ok({ url: documentView(document!).url });
      }
      if (pathname === '/portal/proxies' && method === 'GET') return ok(proxyListView(state, current.id));
      if (pathname === '/portal/proxies' && method === 'POST') {
        const agentFullName = formValue(body, 'agentFullName');
        const validUntil = formValue(body, 'validUntil');
        ensure(agentFullName.length >= 3 && validUntil, 'Укажите ФИО представителя и срок действия.');
        const token = `demo-proxy-${Date.now().toString(36)}`;
        const proxy = {
          id: demoId('proxy'), principalId: current.id, principalName: current.fullName,
          spotNumbers: ownSpots.map((spot) => spot.number), agentFullName, token,
          link: `/proxy-vote/${token}`, fileKey: `demo://proxies/${token}`, url: demoScanUrl(),
          validUntil, isApproved: false, isRevoked: false, rejectionReason: null,
          accessCount: 0, firstAccessedAt: null, lastAccessedAt: null, lastAccessIp: null,
          hasVoted: false, createdAt: new Date().toISOString(), isActive: true,
        };
        state.proxies.push(proxy);
        notify(state, current.id, 'PROXY', 'Доверенность создана',
          `Ссылка для представителя ${agentFullName}: /proxy-vote/${token}`, '/proxies');
        saveDemoState(state);
        return created(proxy);
      }
      if (segments[1] === 'proxies' && segments[3] === 'revoke' && method === 'PATCH') {
        const proxy = state.proxies.find((item) => item.id === segments[2] && item.principalId === current.id);
        ensure(proxy, 'Доверенность не найдена.', 404);
        proxy!.isRevoked = true;
        proxy!.isActive = false;
        saveDemoState(state);
        return ok({ ok: true });
      }
      if (segments[1] === 'proxies' && segments[3] === 'url' && method === 'GET') {
        const proxy = state.proxies.find((item) => item.id === segments[2]);
        ensure(proxy, 'Доверенность не найдена.', 404);
        return ok({ url: demoScanUrl() });
      }
      if (pathname === '/portal/tickets' && method === 'GET') {
        return ok(state.tickets
          .filter((ticket) => ticket.userId === current.id)
          .map((ticket) => ticketView(state, ticket)));
      }
      if (pathname === '/portal/tickets/photos' && method === 'POST') {
        const files = typeof FormData !== 'undefined' && body instanceof FormData ? body.getAll('photos') : [];
        return created({ keys: files.map((_file, index) => `demo-ticket-photo-${Date.now()}-${index}`) });
      }
      if (pathname === '/portal/tickets' && method === 'POST') {
        const spotId = typeof dto.spotId === 'string' && dto.spotId ? dto.spotId : null;
        ensure(spotId === null || ownSpots.some((spot) => spot.id === spotId), 'Не ваше машино-место.', 403);
        ensure(text(dto.description).length >= 5, 'Опишите проблему подробнее.');
        const now = new Date().toISOString();
        const ticket = {
          id: demoId('ticket'), userId: current.id, spotId,
          category: text(dto.category, 'OTHER'), description: text(dto.description),
          status: 'NEW' as const, adminComment: null,
          photoKeys: Array.isArray(dto.photoKeys) ? dto.photoKeys.map(String) : [],
          createdAt: now, updatedAt: now,
        };
        state.tickets.push(ticket);
        saveDemoState(state);
        return created(ticketView(state, ticket));
      }
      if (segments[1] === 'ads' && method === 'GET') {
        const category = params.get('category');
        return ok(state.ads
          .filter((ad) => category && category !== 'ALL' ? ad.category === category : true)
          .filter((ad) => ad.isActive || ad.userId === current.id)
          .map((ad) => ({ ...ad, user: { fullName: userById(state, ad.userId)?.fullName ?? '—' } })));
      }
      if (pathname === '/portal/ads' && method === 'POST') {
        const ad = {
          id: demoId('ad'), userId: current.id,
          category: text(dto.category, 'OTHER'), title: text(dto.title),
          description: text(dto.description), priceText: typeof dto.priceText === 'string' && dto.priceText ? dto.priceText : null,
          contactInfo: text(dto.contactInfo), isActive: true, createdAt: new Date().toISOString(),
        };
        state.ads.push(ad);
        saveDemoState(state);
        return created({ ...ad, user: { fullName: current.fullName } });
      }
      if (segments[1] === 'ads' && segments.length === 3) {
        const ad = state.ads.find((item) => item.id === segments[2] && item.userId === current.id);
        ensure(ad, 'Объявление не найдено.', 404);
        if (method === 'PATCH') {
          if (dto.isActive !== undefined) ad!.isActive = Boolean(dto.isActive);
          saveDemoState(state);
          return ok({ ...ad!, user: { fullName: current.fullName } });
        }
        if (method === 'DELETE') {
          state.ads = state.ads.filter((item) => item.id !== ad!.id);
          saveDemoState(state);
          return noContent();
        }
      }
      if (pathname === '/portal/vehicles' && method === 'GET') {
        return ok(state.vehicles
          .filter((vehicle) => vehicle.userId === current.id)
          .map((vehicle) => vehicleView(vehicle)));
      }
      if (pathname === '/portal/vehicles' && method === 'POST') {
        const plateNumber = normalizePlateNumber(text(dto.plateNumber));
        ensure(plateNumber.length >= 6, 'Некорректный госномер.');
        const vehicle = {
          id: demoId('veh'), userId: current.id, plateNumber,
          model: typeof dto.model === 'string' && dto.model ? dto.model : null,
          createdAt: new Date().toISOString(),
        };
        state.vehicles.push(vehicle);
        saveDemoState(state);
        return created(vehicleView(vehicle));
      }
      if (segments[1] === 'vehicles' && segments[2] === 'notify-block' && method === 'POST') {
        const result = proxyAlertResult(state, dto, current);
        saveDemoState(state);
        return ok(result);
      }
      if (segments[1] === 'vehicles' && segments.length === 3 && method === 'DELETE') {
        const vehicle = state.vehicles.find((item) => item.id === segments[2] && item.userId === current.id);
        ensure(vehicle, 'Авто не найдено.', 404);
        state.vehicles = state.vehicles.filter((item) => item.id !== vehicle!.id);
        saveDemoState(state);
        return noContent();
      }
      // SSE в статической деме не открывается: события приходят локальной шиной.
      // Эндпоинт оставлен как no-op, чтобы контракт совпадал с настоящим API.
      if (pathname === '/portal/notifications/stream' && method === 'GET') {
        return ok({ ok: true });
      }
      if (pathname === '/portal/notifications' && method === 'GET') {
        return ok(state.notifications
          .filter((notification) => notification.userId === current.id)
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
          .map((notification) => notificationView(notification)));
      }
      if (pathname === '/portal/notifications/preferences' && method === 'GET') {
        return ok(preferenceView(preferenceFor(state, current.id)));
      }
      if (pathname === '/portal/notifications/preferences' && method === 'PATCH') {
        let preference = state.notificationPreferences.find((item) => item.userId === current.id);
        if (!preference) {
          preference = defaultNotificationPreference(current.id);
          state.notificationPreferences.push(preference);
        }
        for (const key of [
          'remindMeters', 'remindInvoices', 'remindPolls', 'notifyTickets',
          'notifyVehicleBlock', 'notifyViolations', 'notifyProxy',
          'channelInApp', 'channelMax', 'channelWebPush',
        ] as const) {
          if (typeof dto[key] === 'boolean') preference[key] = dto[key] as boolean;
        }
        saveDemoState(state);
        return ok(preferenceView(preference));
      }
      if (pathname === '/portal/notifications/read-all' && method === 'POST') {
        let updated = 0;
        for (const notification of state.notifications) {
          if (notification.userId === current.id && !notification.isRead) {
            notification.isRead = true;
            updated += 1;
          }
        }
        saveDemoState(state);
        return ok({ updated });
      }
      if (pathname === '/portal/notifications/max' && method === 'GET') {
        return ok({ isBound: Boolean(state.maxBindings[current.id]?.isBound) });
      }
      if (pathname === '/portal/notifications/max/bind' && method === 'POST') {
        const code = text(dto.code).trim();
        ensure(code.length > 0, 'Введите код из чата с ботом.');
        state.maxBindings[current.id] = { isBound: true, boundAt: new Date().toISOString() };
        saveDemoState(state);
        return ok({ isBound: true });
      }
      if (pathname === '/portal/notifications/max' && method === 'DELETE') {
        state.maxBindings[current.id] = { isBound: false, boundAt: null };
        saveDemoState(state);
        return ok({ isBound: false });
      }
      if (pathname === '/portal/notifications/push/vapid-public-key' && method === 'GET') {
        return ok({ publicKey: DEMO_VAPID_PUBLIC_KEY });
      }
      if (pathname === '/portal/notifications/push/subscribe' && method === 'POST') {
        const endpoint = text(dto.endpoint);
        const keys = objectBody(dto.keys);
        ensure(Boolean(endpoint), 'Укажите endpoint подписки.');
        ensure(Boolean(text(keys.p256dh)) && Boolean(text(keys.auth)), 'Некорректные ключи подписки.');
        const currentSubs = state.pushSubscriptions[current.id] ?? [];
        if (!currentSubs.some((item) => item.endpoint === endpoint)) {
          currentSubs.push({
            endpoint,
            keys: { p256dh: text(keys.p256dh), auth: text(keys.auth) },
          });
          state.pushSubscriptions[current.id] = currentSubs;
        }
        saveDemoState(state);
        return ok({ ok: true });
      }
      if (pathname === '/portal/notifications/push/unsubscribe' && method === 'DELETE') {
        const endpoint = text(dto.endpoint);
        state.pushSubscriptions[current.id] = (state.pushSubscriptions[current.id] ?? [])
          .filter((item) => item.endpoint !== endpoint);
        saveDemoState(state);
        return ok({ ok: true });
      }
      if (pathname === '/portal/notifications/simulate' && method === 'POST') {
        // Вместо Cron: демонстрация уведомления и эмуляции MAX в один клик.
        notify(state, current.id, 'METER_REMINDER', 'Напоминание о показаниях',
          'Передайте показания счётчиков до 10 числа.', '/meters');
        saveDemoState(state);
        return ok({ ok: true });
      }
      if (segments[1] === 'notifications' && segments[3] === 'read' && method === 'PATCH') {
        const notification = state.notifications.find(
          (item) => item.id === segments[2] && item.userId === current.id,
        );
        ensure(notification, 'Уведомление не найдено.', 404);
        notification!.isRead = true;
        saveDemoState(state);
        return ok({ updated: 1 });
      }
    }

    // ---------------- СПРАВОЧНИКИ И НАСТРОЙКИ ----------------
    if (pathname === '/users' && method === 'GET') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      return ok(state.users.map((user) => ({
        ...publicUser(user), isActive: true,
        _count: { spots: spotsOfUser(state, user.id).length },
      })));
    }
    if (pathname === '/users' && method === 'POST') {
      requireRole(requireUser(state, options.token), ['ADMIN']);
      const user: DemoUser = {
        id: demoId('u'),
        phone: text(dto.phone) || null, email: text(dto.email) || null,
        fullName: text(dto.fullName, 'Новый демонстрационный пользователь'),
        role: (text(dto.role, 'USER') as DemoUser['role']),
        isMember: Boolean(dto.isMember), isOwnerNonMember: Boolean(dto.isOwnerNonMember),
        isStaff: Boolean(dto.isStaff), egrnDetails: typeof dto.egrnDetails === 'string' && dto.egrnDetails ? dto.egrnDetails : null,
        pdnConsentAt: null, createdAt: new Date().toISOString(),
        password: text(dto.password) || DEMO_PASSWORD,
      };
      state.users.push(user);
      saveDemoState(state);
      return created({ ...publicUser(user), _count: { spots: 0 } });
    }
    if (segments[0] === 'users' && segments[2] === 'role' && method === 'PATCH') {
      requireRole(requireUser(state, options.token), ['ADMIN']);
      const user = userById(state, segments[1]);
      ensure(user, 'Пользователь не найден.', 404);
      if (typeof dto.role === 'string') user!.role = dto.role as DemoUser['role'];
      if (typeof dto.isMember === 'boolean') user!.isMember = dto.isMember;
      if (typeof dto.isOwnerNonMember === 'boolean') user!.isOwnerNonMember = dto.isOwnerNonMember;
      if (typeof dto.isStaff === 'boolean') user!.isStaff = dto.isStaff;
      saveDemoState(state);
      return ok({ ...publicUser(user!), _count: { spots: spotsOfUser(state, user!.id).length } });
    }
    // ---------------- ИМПОРТ РЕЕСТРА (Спринт 9.4) ----------------
    if (pathname === '/admin/registry/preview' && method === 'POST') {
      requireRole(requireUser(state, options.token), ['ADMIN']);
      const file = body instanceof FormData ? body.get('file') : null;
      ensure(
        file && typeof (file as File).arrayBuffer === 'function',
        'Прикрепите файл .xlsx',
        400,
      );
      const workbook = XLSX.read(await (file as File).arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      ensure(sheet, 'В файле нет листов', 400);
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
        raw: false,
      });
      return ok(parseRegistryRows(raw));
    }
    if (pathname === '/admin/registry/import' && method === 'POST') {
      requireRole(requireUser(state, options.token), ['ADMIN']);
      const rows = Array.isArray(dto.rows) ? dto.rows : [];
      ensure(rows.length > 0, 'Нет строк для импорта', 400);
      const seen = new Set<string>();
      const result = {
        createdUsers: 0,
        updatedUsers: 0,
        createdSpots: 0,
        updatedSpots: 0,
        skippedRows: 0,
        temporaryPasswords: [] as Array<{ login: string; password: string }>,
      };
      for (const raw of rows) {
        const parsed = registryImportRowSchema.safeParse(raw);
        if (!parsed.success) {
          result.skippedRows += 1;
          continue;
        }
        const item = parsed.data;
        const login = item.phone ?? item.email ?? '';
        if (seen.has(login)) {
          result.skippedRows += 1;
          continue;
        }
        seen.add(login);

        let user = state.users.find(
          (candidate) =>
            (Boolean(item.phone) && candidate.phone === item.phone) ||
            (Boolean(item.email) && candidate.email === item.email),
        );
        if (!user) {
          user = {
            id: demoId('u'),
            phone: item.phone ?? null,
            email: item.email ?? null,
            fullName: item.fullName,
            role: item.role,
            isMember: item.isMember,
            isOwnerNonMember: item.isOwnerNonMember,
            isStaff: item.isStaff,
            egrnDetails: item.egrnDetails ?? null,
            pdnConsentAt: null,
            createdAt: new Date().toISOString(),
            password: DEMO_PASSWORD,
          };
          state.users.push(user);
          result.createdUsers += 1;
          result.temporaryPasswords.push({ login, password: DEMO_PASSWORD });
        } else {
          user.fullName = item.fullName;
          user.role = item.role;
          user.isMember = item.isMember;
          user.isOwnerNonMember = item.isOwnerNonMember;
          user.isStaff = item.isStaff;
          user.egrnDetails = item.egrnDetails ?? null;
          result.updatedUsers += 1;
        }

        if (item.spotNumber) {
          const area = (item.areaSqm ?? '0').replace(',', '.');
          const spot = state.spots.find((candidate) => candidate.number === item.spotNumber);
          if (spot) {
            spot.ownerId = user.id;
            spot.level = item.level ?? null;
            spot.areaSqm = area;
            result.updatedSpots += 1;
          } else {
            state.spots.push({
              id: demoId('spot'),
              number: item.spotNumber,
              level: item.level ?? null,
              areaSqm: area,
              ownerId: user.id,
            });
            result.createdSpots += 1;
          }
        }
      }
      saveDemoState(state);
      return ok(result);
    }
    if (pathname === '/settings' && method === 'GET') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      return ok(state.settings);
    }
    if (pathname === '/settings' && method === 'PATCH') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const editable: Record<string, unknown> = {};
      for (const key of [
        'gskName', 'inn', 'kpp', 'bankAccount', 'bankName', 'bik', 'corrAccount',
        'feeCalcMode', 'baseTariffKopecks', 'fixedPartKopecks', 'electricityT1Kopecks',
        'electricityT2Kopecks', 'meterSubmissionDeadlineDay', 'invoiceDueDay',
      ] as const) {
        if (dto[key] !== undefined) editable[key] = dto[key];
      }
      Object.assign(state.settings, editable);
      if (dto.voteWeightMode === 'BY_AREA' || dto.voteWeightMode === 'BY_SPOT') {
        state.settings.voteWeightMode = dto.voteWeightMode;
      }
      if (typeof dto.requireMeterPhoto === 'boolean') state.settings.requireMeterPhoto = dto.requireMeterPhoto;
      state.settings.updatedAt = new Date().toISOString();
      saveDemoState(state);
      return ok(state.settings);
    }
    if (pathname === '/settings/public' && method === 'GET') {
      return ok({
        requireMeterPhoto: state.settings.requireMeterPhoto,
        meterSubmissionDeadlineDay: state.settings.meterSubmissionDeadlineDay,
        electricityT1Kopecks: state.settings.electricityT1Kopecks,
        electricityT2Kopecks: state.settings.electricityT2Kopecks,
      });
    }

    // ---------------- АДМИН: ФИНАНСЫ И СЧЁТЧИКИ ----------------
    if (pathname === '/admin/invoices' && method === 'GET') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      return ok(state.invoices.map((invoice) => adminInvoiceRow(state, invoice)));
    }
    if (pathname === '/admin/invoices/summary' && method === 'GET') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      return ok(invoiceSummary(state));
    }
    if (pathname === '/admin/billing/invoices/generate' && method === 'POST') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const period = text(dto.period, new Date().toISOString().slice(0, 7));
      let createdCount = 0;
      let updatedCount = 0;
      let skipped = 0;
      let spotsWithoutReadings = 0;
      for (const spot of state.spots) {
        const existing = state.invoices.find((item) => item.spotId === spot.id && item.period === period);
        if (existing?.status === 'PAID') {
          skipped += 1;
          continue;
        }
        const meter = state.meters.find((item) => item.spotId === spot.id);
        const current = meter && state.readings.find((item) => item.meterId === meter.id && item.period === period);
        if (!current) spotsWithoutReadings += 1;
        if (existing) {
          recomputeInvoice(state, meter ?? { id: '', spotId: spot.id, serialNumber: '', isTwoTariff: false }, period);
          updatedCount += 1;
        } else {
          state.invoices.push(createInvoice(state, spot.id, period));
          if (meter) recomputeInvoice(state, meter, period);
          createdCount += 1;
        }
      }
      saveDemoState(state);
      return ok({
        period, created: createdCount, updated: updatedCount, skipped,
        spotsWithoutReadings,
        rows: state.invoices.filter((item) => item.period === period).map((item) => adminInvoiceRow(state, item)),
      });
    }
    if (segments[1] === 'billing' && segments[2] === 'invoices' && segments[4] === 'status' && method === 'PATCH') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const invoice = state.invoices.find((item) => item.id === segments[3]);
      ensure(invoice, 'Квитанция не найдена.', 404);
      if (dto.status === 'PAID' || dto.status === 'UNPAID' || dto.status === 'VERIFYING') {
        invoice!.status = dto.status;
        invoice!.paidAt = dto.status === 'PAID' ? new Date().toISOString() : null;
      }
      saveDemoState(state);
      return ok(adminInvoiceRow(state, invoice!));
    }
    if (pathname === '/admin/billing/statements/preview' && method === 'POST') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const source = text(dto.text);
      const payments = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 10).map((line, index) => ({
        externalId: `demo-payment-${index}`,
        amountKopecks: Math.round(Math.abs(number(line.split(/\s+/).pop())) * 100),
        purpose: line,
        payerName: 'Демонстрационный плательщик',
        paidAt: new Date().toISOString(),
      }));
      return ok({
        payments,
        matches: payments.map((payment) => ({
          payment,
          candidates: state.invoices.slice(0, 3).map((invoice) => ({
            invoice: adminInvoiceRow(state, invoice),
            score: 80,
            spotNumber: spotById(state, invoice.spotId)?.number ?? '',
          })),
        })),
        appliedExternalIds: [],
      });
    }
    if (pathname === '/admin/billing/statements/apply' && method === 'POST') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const matches = Array.isArray(dto.matches) ? dto.matches : [];
      let applied = 0;
      for (const raw of matches) {
        const match = objectBody(raw);
        const invoice = state.invoices.find((item) => item.id === text(objectBody(match.invoice).id));
        if (invoice) {
          invoice.status = 'PAID';
          invoice.paidAt = new Date().toISOString();
          applied += 1;
        }
      }
      saveDemoState(state);
      return ok({ applied, skipped: matches.length - applied });
    }
    if (pathname === '/admin/billing/funds' && method === 'GET') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      return ok(state.funds.map((fund) => fundView(fund)));
    }
    if (pathname === '/admin/billing/funds' && method === 'POST') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const fund = {
        id: demoId('fund'), title: text(dto.title, 'Новый целевой сбор'),
        description: typeof dto.description === 'string' ? dto.description : null,
        goalKopecks: number(dto.goalKopecks, 100_000), raisedKopecks: 0,
        isActive: true, createdAt: new Date().toISOString(),
      };
      state.funds.push(fund);
      saveDemoState(state);
      return created(fundView(fund));
    }
    if (segments[1] === 'billing' && segments[2] === 'funds' && segments.length === 4 && method === 'PATCH') {
      requireRole(requireUser(state, options.token), FINANCE_ROLES);
      const fund = state.funds.find((item) => item.id === segments[3]);
      ensure(fund, 'Сбор не найден.', 404);
      if (dto.raisedKopecks !== undefined) fund!.raisedKopecks = number(dto.raisedKopecks);
      if (typeof dto.isActive === 'boolean') fund!.isActive = dto.isActive;
      saveDemoState(state);
      return ok(fundView(fund!));
    }
    if (pathname === '/admin/meters/report' && method === 'GET') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      return ok(meterReport(state, params.get('period') ?? '', params.get('status') ?? 'ALL'));
    }
    if (pathname === '/admin/meters/export' && method === 'GET') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      const report = meterReport(state, params.get('period') ?? '', 'ALL');
      const rows = [
        ['Место', 'Владелец', '№ счётчика', 'Т1 прош.', 'Т1 тек.', 'Расход Т1', 'Т2 прош.', 'Т2 тек.', 'Расход Т2', 'Статус'],
        ...report.rows.map((row) => [
          row.spotNumber, row.ownerName, row.serialNumber,
          row.previous.valueT1 ?? '', row.current.valueT1 ?? '', row.consumptionT1 ?? '',
          row.previous.valueT2 ?? '', row.current.valueT2 ?? '', row.consumptionT2 ?? '', row.status,
        ]),
      ];
      return { status: 200, blob: await xlsxBlob(rows) };
    }
    if (segments[1] === 'meters' && segments[3] === 'editability' && method === 'GET') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      const meter = state.meters.find((item) => item.id === segments[2]);
      ensure(meter, 'Счётчик не найден.', 404);
      return ok(meterEditability(state, meter!, params.get('period') ?? '', requireUser(state, options.token).role));
    }
    if (segments[1] === 'meters' && segments[3] === 'photo' && method === 'POST') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      return created({ photoKey: `demo-admin-photo-${segments[2]}-${Date.now()}` });
    }
    if (segments[1] === 'meters' && segments[3] === 'readings' && method === 'POST') {
      const actor = requireUser(state, options.token);
      requireRole(actor, ['ADMIN', 'CHAIRMAN', 'ACCOUNTANT']);
      const meter = state.meters.find((item) => item.id === segments[2]);
      ensure(meter, 'Счётчик не найден.', 404);
      const period = text(dto.period);
      upsertReading(state, meter!, dto);
      const reading = state.readings.find((item) => item.meterId === meter!.id && item.period === period);
      if (reading) {
        reading.isManual = true;
        reading.submittedBy = actor.fullName;
      }
      saveDemoState(state);
      return created({ ok: true });
    }
    if (segments[1] === 'meters' && segments[3] === 'readings' && segments[5] === 'photo' && method === 'DELETE') {
      requireRole(requireUser(state, options.token), PANEL_ROLES);
      const reading = state.readings.find(
        (item) => item.meterId === segments[2] && item.period === segments[4],
      );
      if (reading) reading.photoKey = null;
      saveDemoState(state);
      return noContent();
    }

    // ---------------- АДМИН: УПРАВЛЕНИЕ ----------------
    if (pathname === '/admin/polls' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      return ok(state.polls.map(pollAdminView));
    }
    if (pathname === '/admin/polls' && method === 'POST') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const questions: DemoPoll['questions'] = (Array.isArray(dto.questions) ? dto.questions : [])
        .map((raw, index) => {
          const question = objectBody(raw);
          return {
            id: demoId('q'), text: text(question.text), order: index + 1,
            options: (Array.isArray(question.options) ? question.options : []).map((option) => ({
              id: demoId('opt'), text: String(option),
            })),
          };
        });
      const poll: DemoPoll = {
        id: demoId('poll'), title: text(dto.title, 'Новое собрание'),
        description: typeof dto.description === 'string' ? dto.description : null,
        voterScope: dto.voterScope === 'MEMBERS_ONLY' ? 'MEMBERS_ONLY' : 'ALL_OWNERS',
        quorumPercent: String(number(dto.quorumPercent, 50.01)),
        status: 'DRAFT', startsAt: text(dto.startsAt, new Date().toISOString()),
        endsAt: text(dto.endsAt, new Date(Date.now() + 7 * 86_400_000).toISOString()),
        createdAt: new Date().toISOString(), questions,
      };
      state.polls.push(poll);
      saveDemoState(state);
      return created(pollAdminView(poll));
    }
    if (segments[1] === 'polls' && segments[3] === 'status' && method === 'POST') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      if (dto.status === 'ACTIVE' || dto.status === 'CLOSED' || dto.status === 'DRAFT') poll!.status = dto.status;
      saveDemoState(state);
      return ok(pollAdminView(poll!));
    }
    if (segments[1] === 'polls' && segments[3] === 'questions' && method === 'POST') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      poll!.questions.push({
        id: demoId('q'), text: text(dto.text), order: poll!.questions.length + 1,
        options: (Array.isArray(dto.options) ? dto.options : []).map((option) => ({
          id: demoId('opt'), text: String(option),
        })),
      });
      saveDemoState(state);
      return created(pollAdminView(poll!));
    }
    if (segments[1] === 'polls' && segments[3] === 'results' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      return ok(pollResults(state, poll!));
    }
    if (segments[1] === 'polls' && segments[3] === 'evidence' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      return ok(evidencePackage(state, poll!));
    }
    if (segments[1] === 'polls' && segments[3] === 'member-evidence' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      return ok(evidencePackage(state, poll!, params.get('userId') ?? undefined));
    }
    if (segments[1] === 'polls' && segments[3] === 'export.xlsx' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      const rows = [
        ['Место', 'Площадь', 'Владелец', 'Статус', 'Решения', 'Вес'],
        ...state.spots.map((spot) => [
          spot.number, spot.areaSqm, userById(state, spot.ownerId)?.fullName ?? '',
          userById(state, spot.ownerId)?.isMember ? 'Член ГСК' : 'Собственник-нечлен',
          state.votes.filter((vote) => vote.pollId === poll!.id && vote.spotId === spot.id)
            .map((vote) => vote.optionId).join(', '),
          String(Number(spot.areaSqm)),
        ]),
      ];
      return { status: 200, blob: await xlsxBlob(rows) };
    }
    if (segments[1] === 'polls' && segments[3] === 'protocol.pdf' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const poll = state.polls.find((item) => item.id === segments[2]);
      ensure(poll, 'Собрание не найдено.', 404);
      return {
        status: 200,
        blob: pdfBlob([
          'DEMO PROTOCOL - FICTIONAL DATA',
          `Meeting: ${poll!.title}`,
          `Quorum: ${pollResults(state, poll!).quorum.participationPercent}%`,
        ]),
      };
    }
    if (pathname === '/admin/proxies' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      return ok(state.proxies);
    }
    if (segments[1] === 'proxies' && segments[3] === 'url' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      return ok({ url: demoScanUrl() });
    }
    if (segments[1] === 'proxies' && segments[3] === 'approve' && method === 'PATCH') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const proxy = state.proxies.find((item) => item.id === segments[2]);
      ensure(proxy, 'Доверенность не найдена.', 404);
      proxy!.isApproved = true;
      proxy!.rejectionReason = null;
      saveDemoState(state);
      return ok(proxy!);
    }
    if (segments[1] === 'proxies' && (segments[3] === 'revoke' || segments[3] === 'reject') && method === 'PATCH') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const proxy = state.proxies.find((item) => item.id === segments[2]);
      ensure(proxy, 'Доверенность не найдена.', 404);
      proxy!.isRevoked = true;
      proxy!.isActive = false;
      proxy!.rejectionReason = segments[3] === 'reject' ? 'Демо: скан отклонён правлением.' : null;
      saveDemoState(state);
      return ok(proxy!);
    }
    if (pathname === '/admin/documents' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      return ok(state.documents.map((document) => documentView(document)));
    }
    if (pathname === '/admin/documents' && method === 'POST') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const document = {
        id: demoId('doc'), title: formValue(body, 'title') || text(dto.title),
        category: (formValue(body, 'category') || text(dto.category, 'OTHER')) as 'OTHER',
        fileKey: 'demo://documents/new', fileName: 'demo-document.pdf',
        mimeType: 'application/pdf', sizeBytes: 12_345, publishedAt: new Date().toISOString(),
      };
      state.documents.push(document);
      saveDemoState(state);
      return created(documentView(document));
    }
    if (segments[1] === 'documents' && segments[3] === 'url' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const document = state.documents.find((item) => item.id === segments[2]);
      ensure(document, 'Документ не найден.', 404);
      return ok({ url: documentView(document!).url });
    }
    if (segments[1] === 'documents' && segments.length === 3) {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const document = state.documents.find((item) => item.id === segments[2]);
      ensure(document, 'Документ не найден.', 404);
      if (method === 'PATCH') {
        if (dto.title !== undefined) document!.title = text(dto.title, document!.title);
        if (typeof dto.category === 'string') {
          document!.category = dto.category as 'CHARTER' | 'BUDGET' | 'PROTOCOL' | 'OTHER';
        }
        saveDemoState(state);
        return ok(documentView(document!));
      }
      if (method === 'DELETE') {
        state.documents = state.documents.filter((item) => item.id !== document!.id);
        saveDemoState(state);
        return noContent();
      }
    }
    if (segments[1] === 'tickets' && method === 'GET') {
      const actor = requireUser(state, options.token);
      requireRole(actor, PANEL_ROLES.concat(UserRole.SECURITY));
      const category = params.get('category');
      const status = params.get('status');
      return ok(state.tickets
        .filter((ticket) => actor.role !== UserRole.SECURITY || ['GATES', 'PASS'].includes(ticket.category))
        .filter((ticket) => !category || category === 'ALL' || ticket.category === category)
        .filter((ticket) => !status || status === 'ALL' || ticket.status === status)
        .map((ticket) => ticketView(state, ticket)));
    }
    if (segments[1] === 'tickets' && segments.length === 3 && method === 'PATCH') {
      const actor = requireUser(state, options.token);
      requireRole(actor, PANEL_ROLES.concat(UserRole.SECURITY));
      const ticket = state.tickets.find((item) => item.id === segments[2]);
      ensure(ticket, 'Заявка не найдена.', 404);
      if (actor.role === UserRole.SECURITY) {
        ensure(['GATES', 'PASS'].includes(ticket!.category), 'Охрана работает только с заявками по въезду.', 403);
      } else if (actor.role === UserRole.ACCOUNTANT) {
        throw new DemoHttpError(403, 'Бухгалтер не обрабатывает заявки.');
      }
      if (typeof dto.status === 'string') {
        ticket!.status = dto.status as 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
      }
      if (dto.adminComment !== undefined) ticket!.adminComment = typeof dto.adminComment === 'string' ? dto.adminComment : null;
      ticket!.updatedAt = new Date().toISOString();
      notify(state, ticket!.userId, 'TICKET', 'Статус заявки изменён',
        `Заявка «${ticket!.description}»: ${ticket!.status}.`, '/tickets');
      saveDemoState(state);
      return ok(ticketView(state, ticket!));
    }
    if (segments[1] === 'ads' && method === 'GET') {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const category = params.get('category');
      return ok(state.ads
        .filter((ad) => !category || category === 'ALL' || ad.category === category)
        .map((ad) => ({ ...ad, user: { fullName: userById(state, ad.userId)?.fullName ?? '—' } })));
    }
    if (segments[1] === 'ads' && segments.length >= 3) {
      requireRole(requireUser(state, options.token), GOVERNANCE_ROLES);
      const ad = state.ads.find((item) => item.id === segments[2]);
      ensure(ad, 'Объявление не найдено.', 404);
      if (method === 'PATCH') {
        ad!.isActive = false;
        saveDemoState(state);
        return ok({ ...ad!, user: { fullName: userById(state, ad!.userId)?.fullName ?? '—' } });
      }
      if (method === 'DELETE') {
        state.ads = state.ads.filter((item) => item.id !== ad!.id);
        saveDemoState(state);
        return noContent();
      }
    }
    if (pathname === '/admin/vehicle-alerts' && method === 'GET') {
      requireRole(requireUser(state, options.token), ALERT_VIEWER_ROLES);
      const reason = params.get('reason');
      return ok(state.alerts
        .filter((alert) => !reason || reason === 'ALL' || alert.reason === reason)
        .map((alert) => ({
          id: alert.id, plateNumber: alert.plateNumber, reason: alert.reason,
          message: alert.message, replyRequested: alert.replyRequested,
          senderName: alert.senderName, senderPhone: alert.senderPhone,
          fromUser: {
            fullName: userById(state, alert.fromUserId)?.fullName ?? '—',
            phone: userById(state, alert.fromUserId)?.phone ?? null,
          },
          toUser: {
            fullName: userById(state, alert.toUserId)?.fullName ?? '—',
            phone: userById(state, alert.toUserId)?.phone ?? null,
          },
          notificationBody: alert.notificationBody, createdAt: alert.createdAt,
        })));
    }

    // ---------------- ЗАСЕДАНИЯ ПРАВЛЕНИЯ ----------------
    if (segments[0] === 'board-meetings') {
      const actor = requireUser(state, options.token);
      requireRole(actor, ['ADMIN', 'CHAIRMAN', 'BOARD_MEMBER']);
      if (pathname === '/board-meetings' && method === 'GET') return ok(state.meetings);
      if (pathname === '/board-meetings' && method === 'POST') {
        const meeting: BoardMeeting = {
          id: demoId('meeting'), title: text(dto.title, 'Новое заседание'),
          agenda: text(dto.agenda), status: 'SCHEDULING',
          proposedAt: typeof dto.proposedAt === 'string' ? dto.proposedAt : null,
          currentCandidateAt: typeof dto.proposedAt === 'string' ? dto.proposedAt : null,
          consensusDate: null, scheduledAt: null, place: null, agreedAt: null, heldAt: null,
          respondedCount: 0, participantCount: 3, agreedCount: 0,
          createdAt: new Date().toISOString(), createdById: actor.id,
          createdBy: { fullName: actor.fullName }, secretaryId: null, secretary: null,
          documents: [], participants: [], responses: [],
        };
        state.meetings.push(meeting);
        saveDemoState(state);
        return created(meeting);
      }
      if (pathname === '/board-meetings/pending-count' && method === 'GET') {
        return ok(meetingPendingCount(state));
      }
      const meeting = state.meetings.find((item) => item.id === segments[1]);
      ensure(meeting, 'Заседание не найдено.', 404);
      if (segments[2] === 'evidence' && method === 'GET') return ok(meetingEvidence(state, meeting!));
      if (segments[2] === 'responses' && method === 'POST') {
        meeting!.responses = meeting!.responses.filter((item) => item.userId !== actor.id);
        meeting!.responses.push({
          id: demoId('resp'), userId: actor.id,
          type: dto.type === 'PROPOSE_DATE' ? 'PROPOSE_DATE' : 'CONFIRM',
          agreedToAt: typeof dto.agreedToAt === 'string' ? dto.agreedToAt : null,
          proposedAt: typeof dto.proposedAt === 'string' ? dto.proposedAt : null,
          comment: typeof dto.comment === 'string' ? dto.comment : null,
          createdAt: new Date().toISOString(), user: { fullName: actor.fullName },
        });
        meeting!.respondedCount = meeting!.responses.length;
        meeting!.agreedCount = meeting!.responses.filter((item) => item.type === 'CONFIRM').length;
        saveDemoState(state);
        return ok(meeting!);
      }
      if (segments[2] === 'schedule' && method === 'POST') {
        meeting!.scheduledAt = text(dto.scheduledAt) || null;
        meeting!.place = text(dto.place) || null;
        meeting!.status = 'SCHEDULED';
        saveDemoState(state);
        return ok(meeting!);
      }
      if (segments[2] === 'secretary' && method === 'POST') {
        const secretary = userById(state, text(dto.userId));
        ensure(secretary, 'Секретарь не найден.', 404);
        meeting!.secretaryId = secretary!.id;
        meeting!.secretary = { fullName: secretary!.fullName };
        saveDemoState(state);
        return ok(meeting!);
      }
      if (segments[2] === 'documents' && method === 'POST') {
        meeting!.documents.push({
          id: demoId('mdoc'), title: text(dto.title, 'Документ заседания'),
          fileUrl: text(dto.fileUrl) || demoPhotoUrl(),
          uploadedById: actor.id, uploadedBy: { fullName: actor.fullName },
          createdAt: new Date().toISOString(),
        });
        saveDemoState(state);
        return ok(meeting!);
      }
      if (segments[2] === 'hold' && method === 'POST') {
        meeting!.status = 'HELD';
        meeting!.heldAt = new Date().toISOString();
        saveDemoState(state);
        return ok(meeting!);
      }
    }

    // ---------------- СПРИНТ 7: ОБХОДЫ И НАРУШЕНИЯ ----------------
    if (segments[0] === 'security') {
      const actor = requireUser(state, options.token);
      requireRole(actor, [UserRole.SECURITY]);

      if (pathname === '/security/spots' && method === 'GET') {
        return ok(state.spots.map((spot) => ({ id: spot.id, number: spot.number })));
      }
      if (pathname === '/security/maintenance/tasks' && method === 'GET') {
        return ok(state.maintenanceTasks.filter((task) => task.isActive).map(maintenanceTaskView));
      }
      if (pathname === '/security/maintenance/logs' && method === 'GET') {
        const taskId = params.get('taskId');
        return ok(state.maintenanceLogs
          .filter((log) => !taskId || log.taskId === taskId)
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          .map((log) => maintenanceLogView(state, log)));
      }
      if (pathname === '/security/maintenance/photos' && method === 'POST') {
        return created({ keys: uploadedPhotoKeys(body, 'demo-maintenance-photo') });
      }
      if (pathname === '/security/maintenance/logs' && method === 'POST') {
        const task = state.maintenanceTasks.find((item) => item.id === text(dto.taskId));
        ensure(task, 'Чек-лист обхода не найден.', 404);
        const status = text(dto.status, 'OK') === 'ISSUE_FOUND' ? 'ISSUE_FOUND' : 'OK';
        const photoKeys = Array.isArray(dto.photoKeys)
          ? dto.photoKeys.filter((key): key is string => typeof key === 'string')
          : [];
        const rawResults = Array.isArray(dto.checkResults) ? dto.checkResults : [];
        const checkResults = rawResults.map((entry) => {
          const result = entry as Record<string, unknown>;
          return {
            itemId: text(result.itemId),
            status: text(result.status, 'OK') === 'ISSUE_FOUND' ? 'ISSUE_FOUND' : 'OK',
            comment: typeof result.comment === 'string' ? result.comment : null,
          };
        });
        const createTicket = dto.createTicket !== false;
        let createdTicketId: string | null = null;
        if (status === 'ISSUE_FOUND' && createTicket) {
          const ticket = {
            id: demoId('ticket'), userId: actor.id, spotId: null, category: 'MAINTENANCE',
            description: `Обход охраны: ${task!.title}.${dto.comment ? ` ${String(dto.comment)}` : ''}`,
            status: 'NEW' as const, adminComment: null, photoKeys,
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          };
          state.tickets.unshift(ticket);
          createdTicketId = ticket.id;
        }
        const log = {
          id: demoId('mlog'), taskId: task!.id, performerId: actor.id, status,
          comment: typeof dto.comment === 'string' ? dto.comment : null,
          checkResults, photoKeys, createdTicketId, completedAt: new Date().toISOString(),
        };
        state.maintenanceLogs.unshift(log);
        saveDemoState(state);
        return created(maintenanceLogView(state, log));
      }
      if (pathname === '/security/violations/photos' && method === 'POST') {
        return created({ keys: uploadedPhotoKeys(body, 'demo-violation-photo') });
      }
      if (pathname === '/security/violations' && method === 'GET') {
        expireDemoViolations(state);
        saveDemoState(state);
        const status = params.get('status');
        const category = params.get('category');
        return ok(state.violations
          .filter((item) => item.reporterId === actor.id)
          .filter((item) => !status || status === 'ALL' || item.status === status)
          .filter((item) => !category || category === 'ALL' || item.category === category)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((item) => violationView(state, item)));
      }
      if (pathname === '/security/violations' && method === 'POST') {
        const photoKeys = Array.isArray(dto.photoKeys)
          ? dto.photoKeys.filter((key): key is string => typeof key === 'string')
          : [];
        ensure(photoKeys.length > 0, 'Приложите хотя бы одно фото нарушения.');
        const spotId = typeof dto.spotId === 'string' && dto.spotId ? dto.spotId : null;
        const rawPlate = typeof dto.plateNumber === 'string' ? dto.plateNumber : null;
        ensure(spotId || rawPlate, 'Укажите машино-место или госномер.');
        ensure(!(spotId && rawPlate), 'Укажите что-то одно: место или госномер.');
        const now = new Date().toISOString();
        const violation = {
          id: demoId('violation'), category: text(dto.category, 'OTHER'),
          spotId, plateNumber: rawPlate ? normalizePlateNumber(rawPlate) : null,
          description: text(dto.description), photoKeys, status: 'PENDING_APPROVAL',
          reporterId: actor.id, approverId: null, deadlineAt: null, decisionComment: null,
          resolutionComment: null, resolutionPhotoKeys: [], createdAt: now, updatedAt: now,
        };
        state.violations.unshift(violation);
        for (const member of state.users.filter((item) => GOVERNANCE_ROLES.includes(item.role))) {
          notify(state, member.id, 'VIOLATION', 'Новое нарушение на утверждении',
            `${violation.description} Проверьте фото и задайте срок устранения.`, '/admin/violations');
        }
        saveDemoState(state);
        return created(violationView(state, violation));
      }
    }

    // ---------------- СПРИНТ 7: ПРЕДУПРЕЖДЕНИЯ В КАБИНЕТЕ ----------------
    if (segments[0] === 'portal' && segments[1] === 'violations') {
      const actor = requireUser(state, options.token);
      requireRole(actor, OWNER_ROLES);
      expireDemoViolations(state);
      saveDemoState(state);
      const mine = state.violations.filter((violation) => {
        if (violation.spotId) return spotsOfUser(state, actor.id).some((spot) => spot.id === violation.spotId);
        if (!violation.plateNumber) return false;
        return state.vehicles.some((vehicle) =>
          vehicle.userId === actor.id && vehicle.plateNumber === violation.plateNumber);
      });
      if (pathname === '/portal/violations' && method === 'GET') {
        return ok(mine
          .filter((item) => ['WARNING_ACTIVE', 'BLOCKED', 'RESOLVED'].includes(item.status))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(portalViolationView));
      }
      if (pathname === '/portal/violations/photos' && method === 'POST') {
        return created({ keys: uploadedPhotoKeys(body, 'demo-violation-photo') });
      }
      if (segments.length === 4 && segments[3] === 'resolve' && method === 'POST') {
        const violation = mine.find((item) => item.id === segments[2]);
        ensure(violation, 'Нарушение не найдено.', 404);
        ensure(
          violation!.status === 'WARNING_ACTIVE' || violation!.status === 'BLOCKED',
          'Это нарушение нельзя отметить как устранённое.',
        );
        ensure(violation!.resolutionPhotoKeys.length === 0, 'Фотоотчёт уже отправлен на проверку.');
        const photoKeys = Array.isArray(dto.photoKeys)
          ? dto.photoKeys.filter((key): key is string => typeof key === 'string')
          : [];
        ensure(photoKeys.length > 0, 'Приложите фотоотчёт об устранении.');
        violation!.resolutionPhotoKeys = photoKeys;
        violation!.resolutionComment = typeof dto.comment === 'string' ? dto.comment : null;
        violation!.updatedAt = new Date().toISOString();
        saveDemoState(state);
        return ok(portalViolationView(violation!));
      }
    }

    // ---------------- СПРИНТ 7: ПАНЕЛЬ ПРАВЛЕНИЯ ----------------
    if (segments[0] === 'admin' && segments[1] === 'maintenance' && segments[2] === 'tasks') {
      const actor = requireUser(state, options.token);
      if (pathname === '/admin/maintenance/tasks' && method === 'GET') {
        requireRole(actor, MAINTENANCE_VIEWER_ROLES);
        return ok(state.maintenanceTasks.map(maintenanceTaskView));
      }
      requireRole(actor, ['ADMIN', 'CHAIRMAN']);
      if (pathname === '/admin/maintenance/tasks' && method === 'POST') {
        const rawItems = Array.isArray(dto.items) ? dto.items : [];
        const task = {
          id: demoId('mtask'), title: text(dto.title, 'Новый чек-лист'),
          category: text(dto.category, 'OTHER'), schedule: text(dto.schedule, 'DAILY'),
          description: typeof dto.description === 'string' ? dto.description : null,
          isActive: dto.isActive !== false, sortOrder: state.maintenanceTasks.length,
          items: rawItems.map((entry, index) => ({
            id: demoId('mci'), label: text((entry as Record<string, unknown>).label, 'Пункт проверки'),
            sortOrder: index,
          })),
        };
        state.maintenanceTasks.push(task);
        saveDemoState(state);
        return created(maintenanceTaskView(task));
      }
      if (segments.length === 4 && method === 'PATCH') {
        const task = state.maintenanceTasks.find((item) => item.id === segments[3]);
        ensure(task, 'Чек-лист не найден.', 404);
        if (typeof dto.title === 'string') task!.title = dto.title;
        if (typeof dto.isActive === 'boolean') task!.isActive = dto.isActive;
        if (typeof dto.description === 'string') task!.description = dto.description;
        if (Array.isArray(dto.items)) {
          task!.items = dto.items.map((entry, index) => ({
            id: demoId('mci'), label: text((entry as Record<string, unknown>).label, 'Пункт проверки'),
            sortOrder: index,
          }));
        }
        saveDemoState(state);
        return ok(maintenanceTaskView(task!));
      }
    }
    if (segments[0] === 'admin' && segments[1] === 'maintenance' && segments[2] === 'logs') {
      requireRole(requireUser(state, options.token), MAINTENANCE_VIEWER_ROLES);
      if (pathname === '/admin/maintenance/logs' && method === 'GET') {
        const taskId = params.get('taskId');
        const status = params.get('status');
        const from = params.get('from');
        const to = params.get('to');
        return ok(state.maintenanceLogs
          .filter((log) => !taskId || log.taskId === taskId)
          .filter((log) => !status || status === 'ALL' || log.status === status)
          .filter((log) => !from || log.completedAt >= from)
          .filter((log) => !to || log.completedAt <= to)
          .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
          .map((log) => maintenanceLogView(state, log)));
      }
    }
    if (segments[0] === 'admin' && segments[1] === 'violations') {
      const actor = requireUser(state, options.token);
      requireRole(actor, GOVERNANCE_ROLES);
      expireDemoViolations(state);
      saveDemoState(state);
      if (pathname === '/admin/violations' && method === 'GET') {
        const status = params.get('status');
        const category = params.get('category');
        return ok(state.violations
          .filter((item) => !status || status === 'ALL' || item.status === status)
          .filter((item) => !category || category === 'ALL' || item.category === category)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((item) => violationView(state, item)));
      }
      if (segments.length === 4) {
        const violation = state.violations.find((item) => item.id === segments[2]);
        ensure(violation, 'Нарушение не найдено.', 404);
        ensure(violation!.status === 'PENDING_APPROVAL' ||
          (segments[3] === 'confirm' && ['WARNING_ACTIVE', 'BLOCKED'].includes(violation!.status)),
        'Нарушение уже рассмотрено или действие недоступно.', 400);
        if (segments[3] === 'approve') {
          ensure(typeof dto.deadlineAt === 'string', 'Укажите срок устранения.');
          violation!.status = 'WARNING_ACTIVE';
          violation!.approverId = actor.id;
          violation!.deadlineAt = String(dto.deadlineAt);
          violation!.decisionComment = text(dto.comment);
        } else if (segments[3] === 'reject') {
          violation!.status = 'REJECTED';
          violation!.approverId = actor.id;
          violation!.decisionComment = text(dto.reason);
          notify(state, violation!.reporterId, 'VIOLATION', 'Нарушение отклонено', text(dto.reason), '/violations');
        } else if (segments[3] === 'confirm') {
          ensure(violation!.resolutionPhotoKeys.length > 0, 'Пайщик ещё не приложил фотоотчёт.');
          violation!.status = 'RESOLVED';
          violation!.approverId = actor.id;
          if (typeof dto.comment === 'string') violation!.resolutionComment = dto.comment;
        } else {
          throw new DemoHttpError(404, 'Действие с нарушением не найдено.');
        }
        violation!.updatedAt = new Date().toISOString();
        saveDemoState(state);
        return ok(violationView(state, violation!));
      }
    }

    throw new DemoHttpError(404, `Демо-реализация эндпоинта ${method} ${pathname} не найдена.`);
  } catch (error) {
    const demoError = error instanceof DemoHttpError
      ? error
      : new DemoHttpError(500, error instanceof Error ? error.message : 'Ошибка демо-режима');
    return {
      status: demoError.status,
      body: {
        statusCode: demoError.status,
        message: demoError.message,
        ...(demoError.code ? { code: demoError.code } : {}),
      },
    };
  }
}

/** Проверка допуска места к собранию по 338-ФЗ. */
function isEligibleFor(state: DemoState, spotId: string, poll: DemoPoll): boolean {
  const spot = spotById(state, spotId);
  const owner = spot ? userById(state, spot.ownerId) : undefined;
  if (!owner) return false;
  return poll.voterScope === 'MEMBERS_ONLY' ? owner.isMember : owner.isMember || owner.isOwnerNonMember;
}
