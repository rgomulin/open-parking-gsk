import {
  buildBallotCanonical,
  buildPaymentQR,
  calculateQuorum,
  currentMeterPeriod,
  invoiceDueDate,
  isMeterPeriodEditable,
  isSpotEligible,
  optionPercent,
  optionResultWeight,
  spotVoteWeight,
  validateMeterValues,
} from '@gsk/shared';
import type {
  AdminInvoiceRow,
  AdminInvoiceSummary,
  BallotSpot,
  EvidencePackage,
  GskDocumentView,
  MemberEvidencePackage,
  MeterEditability,
  MeterReport,
  MyMeter,
  NotificationType,
  MaintenanceLogView,
  MaintenanceTaskView,
  PollAdminView,
  PortalViolationView,
  PollResultsView,
  PortalInvoiceView,
  PortalProxyList,
  ProxyVoteAccess,
  TargetFundView,
  ViolationView,
} from '@gsk/shared';
import type { AppNotification, BoardMeeting, Spot, Ticket, Vehicle } from '../../types';
import { DEMO_BANK, demoPhotoUrl, demoScanUrl } from './data';
import type {
  DemoFund,
  DemoInvoice,
  DemoMeter,
  DemoPoll,
  DemoReading,
  DemoSpot,
  DemoState,
  DemoUser,
} from './types';

export function publicUser(user: DemoUser) {
  const { password: _password, ...rest } = user;
  return rest;
}

export function spotsOfUser(state: DemoState, userId: string): DemoSpot[] {
  return state.spots.filter((spot) => spot.ownerId === userId);
}

export function userById(state: DemoState, id: string): DemoUser | undefined {
  return state.users.find((user) => user.id === id);
}

export function spotById(state: DemoState, id: string): DemoSpot | undefined {
  return state.spots.find((spot) => spot.id === id);
}

function requisites() {
  return {
    name: DEMO_BANK.gskName,
    inn: DEMO_BANK.inn,
    kpp: DEMO_BANK.kpp,
    account: DEMO_BANK.bankAccount,
    bankName: DEMO_BANK.bankName,
    bik: DEMO_BANK.bik,
    corrAccount: DEMO_BANK.corrAccount,
  };
}

export function portalInvoice(state: DemoState, invoice: DemoInvoice): PortalInvoiceView {
  const spot = spotById(state, invoice.spotId)!;
  const owner = userById(state, spot.ownerId)!;
  return {
    id: invoice.id,
    period: invoice.period,
    spotNumber: spot.number,
    ownerName: owner.fullName,
    baseFeeKopecks: invoice.baseFeeKopecks,
    targetFeeKopecks: invoice.targetFeeKopecks,
    electricityKopecks: invoice.electricityKopecks,
    totalKopecks: invoice.totalKopecks,
    purposeText: invoice.purposeText,
    status: invoice.status,
    paidAt: invoice.paidAt,
    dueDate: invoiceDueDate(invoice.period, state.settings.invoiceDueDay),
    qrString: buildPaymentQR(DEMO_BANK, {
      purpose: invoice.purposeText,
      amountKopecks: invoice.totalKopecks,
    }),
    requisites: requisites(),
    consumption: {
      consumptionT1: invoice.consumptionT1,
      consumptionT2: invoice.consumptionT2,
      hasReadings: invoice.hasReadings,
    },
  };
}

export function adminInvoiceRow(state: DemoState, invoice: DemoInvoice): AdminInvoiceRow {
  const spot = spotById(state, invoice.spotId)!;
  return {
    id: invoice.id,
    period: invoice.period,
    spotNumber: spot.number,
    ownerName: userById(state, spot.ownerId)?.fullName ?? '—',
    baseFeeKopecks: invoice.baseFeeKopecks,
    electricityKopecks: invoice.electricityKopecks,
    targetFeeKopecks: invoice.targetFeeKopecks,
    totalKopecks: invoice.totalKopecks,
    status: invoice.status,
    paidAt: invoice.paidAt,
    purposeText: invoice.purposeText,
  };
}

export function invoiceSummary(state: DemoState): AdminInvoiceSummary {
  const totalKopecks = state.invoices.reduce((sum, invoice) => sum + invoice.totalKopecks, 0);
  const paid = state.invoices.filter((invoice) => invoice.status === 'PAID');
  const unpaidKopecks = totalKopecks - paid.reduce((sum, invoice) => sum + invoice.totalKopecks, 0);
  return {
    totalKopecks, unpaidKopecks,
    paidKopecks: totalKopecks - unpaidKopecks,
    count: state.invoices.length,
    paidCount: paid.length,
    unpaidCount: state.invoices.length - paid.length,
  };
}

export function fundView(fund: DemoFund): TargetFundView {
  const progressPercent = fund.goalKopecks > 0
    ? Math.round((fund.raisedKopecks / fund.goalKopecks) * 100)
    : 0;
  const rest = Math.max(0, fund.goalKopecks - fund.raisedKopecks);
  return {
    id: fund.id, title: fund.title, description: fund.description,
    goalKopecks: fund.goalKopecks, raisedKopecks: fund.raisedKopecks,
    progressPercent, isActive: fund.isActive, createdAt: fund.createdAt,
    requisites: requisites(),
    qrString: fund.isActive
      ? buildPaymentQR(DEMO_BANK, {
          purpose: `Целевой взнос «${fund.title}»`,
          amountKopecks: rest,
        })
      : undefined,
  };
}

function readingView(reading: DemoReading) {
  return {
    id: reading.id,
    period: reading.period,
    valueT1: reading.valueT1,
    valueT2: reading.valueT2,
    photoKey: reading.photoKey,
    photoUrl: reading.photoKey ? demoPhotoUrl() : null,
    submittedAt: reading.submittedAt,
    isManual: reading.isManual,
    submittedBy: reading.submittedBy,
    note: reading.note,
  };
}

export function meterView(state: DemoState, meter: DemoMeter): MyMeter {
  const readings = state.readings
    .filter((reading) => reading.meterId === meter.id)
    .sort((left, right) => right.period.localeCompare(left.period))
    .map(readingView);
  const current = currentMeterPeriod();
  return {
    id: meter.id, serialNumber: meter.serialNumber, isTwoTariff: meter.isTwoTariff,
    spot: { id: meter.spotId, number: spotById(state, meter.spotId)?.number ?? '—' },
    readings,
    lastReading: readings[0] ?? null,
    currentReading: readings.find((reading) => reading.period === current) ?? null,
    previousReading: readings.find((reading) => reading.period < current) ?? null,
  };
}

export function meterReport(state: DemoState, period: string, status: string): MeterReport {
  const rows = state.meters.map((meter) => {
    const spot = spotById(state, meter.spotId)!;
    const readings = state.readings.filter((reading) => reading.meterId === meter.id);
    const previousReadings = readings
      .filter((reading) => reading.period < period)
      .sort((left, right) => right.period.localeCompare(left.period));
    const previous = previousReadings[0];
    const current = readings.find((reading) => reading.period === period);
    const consumptionT1 = current && previous ? Number(current.valueT1) - Number(previous.valueT1) : null;
    const consumptionT2 = current?.valueT2 && previous?.valueT2
      ? Number(current.valueT2) - Number(previous.valueT2) : null;
    return {
      meterId: meter.id, spotNumber: spot.number,
      ownerName: userById(state, spot.ownerId)?.fullName ?? '—',
      serialNumber: meter.serialNumber, isTwoTariff: meter.isTwoTariff,
      previous: {
        period: previous?.period ?? null,
        valueT1: previous?.valueT1 ?? null,
        valueT2: previous?.valueT2 ?? null,
      },
      current: current
        ? {
            readingId: current.id, valueT1: current.valueT1, valueT2: current.valueT2,
            submittedAt: current.submittedAt, photoKey: current.photoKey,
            photoUrl: current.photoKey ? demoPhotoUrl() : null,
            isManual: current.isManual, note: current.note,
          }
        : {
            readingId: null, valueT1: null, valueT2: null, submittedAt: null,
            photoKey: null, photoUrl: null, isManual: false, note: null,
          },
      consumptionT1: consumptionT1 === null ? null : String(consumptionT1),
      consumptionT2: consumptionT2 === null ? null : String(consumptionT2),
      status: current ? 'SUBMITTED' as const : 'MISSING' as const,
    };
  });
  const filtered = status === 'ALL' ? rows : rows.filter((row) => row.status === status);
  return {
    period,
    canEdit: true,
    summary: {
      total: rows.length,
      submitted: rows.filter((row) => row.status === 'SUBMITTED').length,
      missing: rows.filter((row) => row.status === 'MISSING').length,
    },
    rows: filtered,
  };
}

/** Проверка показаний та же, что на бэкенде: общая функция из @gsk/shared. */
export function validateReading(
  state: DemoState,
  meter: DemoMeter,
  input: { period: string; valueT1: number; valueT2: number | null; photoKey: string | null },
): string[] {
  const readings = state.readings.filter((reading) => reading.meterId === meter.id);
  const previous = readings
    .filter((reading) => reading.period < input.period)
    .sort((left, right) => right.period.localeCompare(left.period))[0];
  const next = readings
    .filter((reading) => reading.period > input.period)
    .sort((left, right) => left.period.localeCompare(right.period))[0];
  return validateMeterValues(
    input,
    {
      isTwoTariff: meter.isTwoTariff,
      previousPeriod: previous?.period ?? null,
      previousT1: previous ? Number(previous.valueT1) : null,
      previousT2: previous?.valueT2 ? Number(previous.valueT2) : null,
      nextPeriod: next?.period ?? null,
      nextT1: next ? Number(next.valueT1) : null,
      nextT2: next?.valueT2 ? Number(next.valueT2) : null,
      requirePhoto: state.settings.requireMeterPhoto,
    },
  ).map((issue) => issue.message);
}

export function meterEditability(
  state: DemoState,
  meter: DemoMeter,
  period: string,
  role: string,
): MeterEditability {
  const invoice = state.invoices.find((item) => item.spotId === meter.spotId && item.period === period);
  const invoicePaid = invoice?.status === 'PAID';
  const editableBeforeDeadline = isMeterPeriodEditable(period, state.settings.meterSubmissionDeadlineDay);
  const canOverride = ['ADMIN', 'CHAIRMAN', 'ACCOUNTANT'].includes(role) && !invoicePaid;
  const editable = !invoicePaid && (editableBeforeDeadline || canOverride);
  return {
    period, editable, canOverride, invoicePaid,
    photoDeletable: true,
    reason: invoicePaid
      ? 'Квитанция за этот период оплачена — показания неизменяемы.'
      : editable
        ? null
        : `Срок сдачи истёк (до ${state.settings.meterSubmissionDeadlineDay} числа). Изменить показания могут администратор, председатель и бухгалтер.`,
  };
}

export function portalSpot(state: DemoState, spot: DemoSpot): Spot {
  const owner = userById(state, spot.ownerId);
  return {
    id: spot.id, number: spot.number, level: spot.level, areaSqm: spot.areaSqm,
    owner: owner
      ? {
          fullName: owner.fullName, isMember: owner.isMember,
          isOwnerNonMember: owner.isOwnerNonMember, isStaff: owner.isStaff,
        }
      : undefined,
  };
}

export function ticketView(state: DemoState, ticket: import('./types').DemoTicket): Ticket {
  return {
    id: ticket.id, userId: ticket.userId, category: ticket.category,
    description: ticket.description, status: ticket.status, adminComment: ticket.adminComment,
    photoKeys: ticket.photoKeys,
    photoUrls: ticket.photoKeys.map(() => demoPhotoUrl()),
    spot: ticket.spotId ? { number: spotById(state, ticket.spotId)?.number ?? '—' } : null,
    user: { fullName: userById(state, ticket.userId)?.fullName ?? '—' },
    createdAt: ticket.createdAt, updatedAt: ticket.updatedAt,
  };
}

// ---------------------- СПРИНТ 7: ОБХОДЫ И НАРУШЕНИЯ ----------------------

/** Ленивый переход просроченных предупреждений в BLOCKED (аналог серверного). */
export function expireDemoViolations(state: DemoState): void {
  const now = Date.now();
  for (const violation of state.violations) {
    if (
      violation.status === 'WARNING_ACTIVE' &&
      violation.deadlineAt &&
      new Date(violation.deadlineAt).getTime() < now
    ) {
      violation.status = 'BLOCKED';
      violation.updatedAt = new Date().toISOString();
    }
  }
}

export function maintenanceTaskView(
  task: import('./types').DemoMaintenanceTask,
): MaintenanceTaskView {
  return {
    id: task.id, title: task.title,
    category: task.category as MaintenanceTaskView['category'],
    schedule: task.schedule as MaintenanceTaskView['schedule'],
    description: task.description, isActive: task.isActive, sortOrder: task.sortOrder,
    items: task.items.slice().sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

export function maintenanceLogView(
  state: DemoState,
  log: import('./types').DemoMaintenanceLog,
): MaintenanceLogView {
  const task = state.maintenanceTasks.find((item) => item.id === log.taskId);
  return {
    id: log.id, taskId: log.taskId, taskTitle: task?.title ?? 'Обход',
    performerId: log.performerId,
    performerName: userById(state, log.performerId)?.fullName ?? 'Охрана',
    status: log.status as MaintenanceLogView['status'],
    comment: log.comment,
    checkResults: log.checkResults.map((result) => ({
      ...result,
      label: task?.items.find((item) => item.id === result.itemId)?.label ?? result.itemId,
      status: result.status as MaintenanceLogView['checkResults'][number]['status'],
    })),
    photoKeys: log.photoKeys,
    photoUrls: log.photoKeys.map(() => demoPhotoUrl()),
    createdTicketId: log.createdTicketId,
    completedAt: log.completedAt,
  };
}

export function violationView(
  state: DemoState,
  violation: import('./types').DemoViolation,
): ViolationView {
  return {
    id: violation.id,
    category: violation.category as ViolationView['category'],
    spotId: violation.spotId,
    spotNumber: violation.spotId ? spotById(state, violation.spotId)?.number ?? null : null,
    plateNumber: violation.plateNumber,
    description: violation.description,
    status: violation.status as ViolationView['status'],
    photoKeys: violation.photoKeys,
    photoUrls: violation.photoKeys.map(() => demoPhotoUrl()),
    reporterId: violation.reporterId,
    reporterName: userById(state, violation.reporterId)?.fullName ?? null,
    approverId: violation.approverId,
    approverName: violation.approverId ? userById(state, violation.approverId)?.fullName ?? null : null,
    deadlineAt: violation.deadlineAt,
    decisionComment: violation.decisionComment,
    resolutionComment: violation.resolutionComment,
    resolutionPhotoKeys: violation.resolutionPhotoKeys,
    resolutionPhotoUrls: violation.resolutionPhotoKeys.map(() => demoPhotoUrl()),
    isBlocked: violation.status === 'BLOCKED',
    createdAt: violation.createdAt,
    updatedAt: violation.updatedAt,
  };
}

/** Обезличенный DTO для баннера пайщика (152-ФЗ): без данных охраны и правления. */
export function portalViolationView(
  violation: import('./types').DemoViolation,
): PortalViolationView {
  return {
    id: violation.id,
    category: violation.category as PortalViolationView['category'],
    description: violation.description,
    status: violation.status as PortalViolationView['status'],
    deadlineAt: violation.deadlineAt,
    decisionComment: violation.decisionComment,
    photoUrls: violation.photoKeys.map(() => demoPhotoUrl()),
    resolutionPhotoUrls: violation.resolutionPhotoKeys.map(() => demoPhotoUrl()),
    isBlocked: violation.status === 'BLOCKED',
    createdAt: violation.createdAt,
  };
}

export function vehicleView(vehicle: import('./types').DemoVehicle): Vehicle {
  return {
    id: vehicle.id, plateNumber: vehicle.plateNumber, model: vehicle.model,
    createdAt: vehicle.createdAt,
  };
}

export function notificationView(notification: import('./types').DemoNotification): AppNotification {
  return {
    id: notification.id, type: notification.type as NotificationType, title: notification.title,
    body: notification.body, link: notification.link, isRead: notification.isRead,
    createdAt: notification.createdAt,
  };
}

/** Безопасный DTO для гостевой ссылки: только вопросы и номера мест доверителя. */
export function proxyVoteAccess(state: DemoState, token: string): ProxyVoteAccess | null {
  const proxy = state.proxies.find((item) => item.token === token);
  if (!proxy || proxy.isRevoked || !proxy.isActive) return null;
  const principal = userById(state, proxy.principalId);
  if (!principal) return null;
  const spots = spotsOfUser(state, principal.id);
  const polls = state.polls
    .filter((poll) => poll.status === 'ACTIVE')
    .filter((poll) => spots.length > 0 && isSpotEligible(principal, poll.voterScope))
    .map((poll) => ({
      id: poll.id, title: poll.title, description: poll.description,
      voterScope: poll.voterScope, status: poll.status,
      startsAt: poll.startsAt, endsAt: poll.endsAt, quorumPercent: Number(poll.quorumPercent),
      questions: poll.questions.map((question) => ({
        id: question.id, text: question.text,
        options: question.options.map((option) => ({ id: option.id, text: option.text })),
      })),
      voted: state.votes
        .filter((vote) => vote.pollId === poll.id && vote.proxyId === proxy.id)
        .map((vote) => ({ questionId: vote.questionId, spotId: vote.spotId })),
    }));
  return {
    principalName: proxy.principalName,
    spots: spots.map((spot) => ({
      spotId: spot.id, number: spot.number, areaSqm: Number(spot.areaSqm),
      weight: spotVoteWeight(state.settings.voteWeightMode, spot.areaSqm),
    })),
    polls,
  };
}

export function documentView(document: import('./types').DemoDocument): GskDocumentView {
  return {
    id: document.id, title: document.title, category: document.category,
    fileKey: document.fileKey, fileName: document.fileName, mimeType: document.mimeType,
    sizeBytes: document.sizeBytes, publishedAt: document.publishedAt, url: demoScanUrl(),
  };
}

export function proxyListView(state: DemoState, userId: string): PortalProxyList {
  return {
    items: state.proxies
      .filter((proxy) => proxy.principalId === userId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
  };
}

export function pollAdminView(poll: DemoPoll): PollAdminView {
  return {
    id: poll.id, title: poll.title, description: poll.description,
    voterScope: poll.voterScope, quorumPercent: poll.quorumPercent, status: poll.status,
    startsAt: poll.startsAt, endsAt: poll.endsAt,
    questions: poll.questions.map((question) => ({
      id: question.id, text: question.text, order: question.order,
      options: question.options.map((option) => ({ id: option.id, text: option.text })),
    })),
  };
}

export function pollView(state: DemoState, poll: DemoPoll, user: DemoUser) {
  const hasVoted = state.votes.some(
    (vote) => vote.pollId === poll.id && vote.voterId === user.id,
  ) || state.votes.some((vote) =>
    vote.pollId === poll.id && state.proxies.some(
      (proxy) => proxy.id === vote.proxyId && proxy.principalId === user.id,
    ),
  );
  return {
    ...pollAdminView(poll),
    _count: { votes: state.votes.filter((vote) => vote.pollId === poll.id).length },
    hasVoted,
  };
}

export function ballotSpots(state: DemoState, poll: DemoPoll, user: DemoUser): BallotSpot[] {
  const spots: BallotSpot[] = [];
  const seen = new Set<string>();
  for (const spot of spotsOfUser(state, user.id)) {
    if (!isSpotEligible(user, poll.voterScope)) continue;
    seen.add(spot.id);
    spots.push(ballotSpot(state, poll, spot.id, user.id, null, true, user.fullName));
  }
  for (const proxy of state.proxies.filter(
    (item) => item.principalId === user.id && item.isApproved && item.isActive && !item.isRevoked,
  )) {
    for (const spot of spotsOfUser(state, proxy.principalId)) {
      // Место доверителя уже доступно напрямую — не дублируем его в списке.
      if (seen.has(spot.id) || !isSpotEligible(user, poll.voterScope)) continue;
      seen.add(spot.id);
      spots.push(ballotSpot(state, poll, spot.id, user.id, proxy.id, false, proxy.principalName));
    }
  }
  return spots;
}

function ballotSpot(
  state: DemoState,
  poll: DemoPoll,
  spotId: string,
  ownerId: string,
  proxyId: string | null,
  isMine: boolean,
  ownerName: string,
): BallotSpot {
  const spot = spotById(state, spotId)!;
  const owner = userById(state, ownerId)!;
  return {
    spotId: spot.id, spotNumber: spot.number, areaSqm: Number(spot.areaSqm),
    ownerId, ownerName,
    ownerIsMember: owner.isMember, ownerIsOwnerNonMember: owner.isOwnerNonMember,
    proxyId, proxyNumber: proxyId ? proxyId.slice(-8) : null, isMine,
    weight: spotVoteWeight(state.settings.voteWeightMode, spot.areaSqm),
    votedQuestionIds: state.votes
      .filter((vote) => vote.pollId === poll.id && vote.spotId === spot.id)
      .map((vote) => vote.questionId),
  };
}

export function ballotPreview(
  state: DemoState,
  poll: DemoPoll,
  spotId: string,
  questionId: string,
  optionId: string,
  user: DemoUser,
) {
  const spot = spotById(state, spotId);
  if (!spot) return null;
  const weight = spotVoteWeight(state.settings.voteWeightMode, spot.areaSqm);
  const canonical = buildBallotCanonical({
    pollId: poll.id, questionId, optionId, spotId,
    ownerId: spot.ownerId, voterId: user.id, weight,
  });
  return {
    spotId, ownerId: spot.ownerId, weight, canonical,
    hash: `${canonical.length.toString(16)}-${weight.toFixed(2)}-${canonical.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`,
  };
}

function votingSpots(state: DemoState) {
  return state.spots.map((spot) => {
    const owner = userById(state, spot.ownerId)!;
    return { id: spot.id, areaSqm: spot.areaSqm, owner };
  });
}

export function pollResults(state: DemoState, poll: DemoPoll): PollResultsView {
  const votes = state.votes.filter((vote) => vote.pollId === poll.id);
  const quorum = calculateQuorum({
    spots: votingSpots(state),
    votes: votes.map((vote) => ({ spotId: vote.spotId, weight: vote.weight })),
    voterScope: poll.voterScope,
    voteWeightMode: state.settings.voteWeightMode,
    quorumPercent: Number(poll.quorumPercent),
  });
  const eligibleSpotCount = state.spots.filter((spot) =>
    isSpotEligible(userById(state, spot.ownerId)!, poll.voterScope),
  ).length;
  return {
    pollId: poll.id, title: poll.title, status: poll.status, voterScope: poll.voterScope,
    startsAt: poll.startsAt, endsAt: poll.endsAt, quorumPercent: Number(poll.quorumPercent),
    voteWeightMode: state.settings.voteWeightMode, quorum,
    eligibleSpotCount,
    votedSpotCount: new Set(votes.map((vote) => vote.spotId)).size,
    questions: poll.questions.map((question) => {
      const questionVotes = votes.filter((vote) => vote.questionId === question.id);
      const totalWeight = questionVotes.reduce((sum, vote) => sum + vote.weight, 0);
      return {
        id: question.id, text: question.text,
        options: question.options.map((option) => {
          const result = optionResultWeight(questionVotes, option.id);
          return {
            id: option.id, text: option.text, voteCount: result.voteCount, weight: result.weight,
            percent: optionPercent(result.weight, totalWeight),
          };
        }),
      };
    }),
  };
}

export function evidencePackage(
  state: DemoState,
  poll: DemoPoll,
  targetUserId?: string,
): MemberEvidencePackage | EvidencePackage {
  const results = pollResults(state, poll);
  const votes = state.votes.filter((vote) => vote.pollId === poll.id);
  const questions = poll.questions.map((question) => ({
    id: question.id, text: question.text,
    options: question.options.map((option) => {
      const result = optionResultWeight(votes.filter((vote) => vote.questionId === question.id), option.id);
      return { id: option.id, text: option.text, voteCount: result.voteCount, weight: result.weight };
    }),
  }));
  const common = {
    generatedAt: new Date().toISOString(),
    disclaimer: 'ДЕМОНСТРАЦИОННЫЙ ПАКЕТ: подпись и сертификат недоступны, данные вымышлены.',
    poll: {
      id: poll.id, title: poll.title, voterScope: poll.voterScope, status: poll.status,
      startsAt: poll.startsAt, endsAt: poll.endsAt,
    },
    questions,
    quorum: results.quorum,
    protocolText: `Демонстрационный протокол собрания «${poll.title}». Явка ${results.quorum.participationPercent}%, кворум ${results.quorum.reached ? 'достигнут' : 'не достигнут'}.`,
  };
  if (targetUserId) {
    const myBallots = votes
      .filter((vote) => vote.ownerId === targetUserId || vote.voterId === targetUserId)
      .map((vote) => ({
        voteId: vote.id, votedAt: vote.createdAt,
        questionText: poll.questions.find((question) => question.id === vote.questionId)?.text ?? '',
        optionText: poll.questions.flatMap((question) => question.options)
          .find((option) => option.id === vote.optionId)?.text ?? '',
        spotNumber: spotById(state, vote.spotId)?.number ?? '',
        weight: vote.weight, ballotHash: vote.ballotHash, ballotCanonical: vote.ballotCanonical,
        signature: vote.signature, certificate: vote.certificate,
        signerName: vote.signerName, isVerified: true, verificationMode: 'MOCK' as const,
        verifiedAt: vote.createdAt,
      }));
    return { ...common, myBallots };
  }
  return {
    ...common,
    poll: { ...common.poll, quorumPercent: Number(poll.quorumPercent) },
    ballots: votes.map((vote) => ({
      voteId: vote.id, votedAt: vote.createdAt,
      questionText: poll.questions.find((question) => question.id === vote.questionId)?.text ?? '',
      optionText: poll.questions.flatMap((question) => question.options)
        .find((option) => option.id === vote.optionId)?.text ?? '',
      spotNumber: spotById(state, vote.spotId)?.number ?? '',
      ownerName: userById(state, vote.ownerId)?.fullName ?? '—',
      voterName: vote.voterId ? userById(state, vote.voterId)?.fullName ?? '—' : 'Представитель по доверенности',
      weight: vote.weight, ballotHash: vote.ballotHash, ballotCanonical: vote.ballotCanonical,
      signature: vote.signature, certificate: vote.certificate,
      timestampToken: null, signerName: vote.signerName, signerSnils: null,
      method: vote.method, verificationMode: 'MOCK' as const, isVerified: true,
      verifiedAt: vote.createdAt,
    })),
    audit: votes.map((vote) => ({
      id: `audit-${vote.id}`, action: 'VOTE', detail: 'Демонстрационный голос',
      ballotHash: vote.ballotHash, ipAddress: vote.ipAddress, createdAt: vote.createdAt,
    })),
  };
}

export function meetingEvidence(state: DemoState, meeting: BoardMeeting) {
  return {
    generatedAt: new Date().toISOString(),
    disclaimer: 'ДЕМОНСТРАЦИОННЫЙ ПАКЕТ: данные вымышлены.',
    meeting: {
      id: meeting.id, title: meeting.title, agenda: meeting.agenda, status: meeting.status,
      createdAt: meeting.createdAt, createdBy: meeting.createdBy.fullName,
      proposedAt: meeting.proposedAt, consensusDate: meeting.consensusDate,
      agreedAt: meeting.agreedAt, scheduledAt: meeting.scheduledAt, place: meeting.place,
      heldAt: meeting.heldAt, secretary: meeting.secretary?.fullName ?? null,
    },
    documents: meeting.documents.map((item) => ({
      title: item.title, fileUrl: item.fileUrl, uploadedBy: item.uploadedBy.fullName,
      createdAt: item.createdAt,
    })),
    participants: meeting.participants.map((item) => ({
      fullName: item.user.fullName, role: item.user.role,
      flags: {
        isMember: userById(state, item.userId)?.isMember ?? false,
        isOwnerNonMember: userById(state, item.userId)?.isOwnerNonMember ?? false,
        isStaff: userById(state, item.userId)?.isStaff ?? false,
      },
      response: meeting.responses.find((response) => response.userId === item.userId) ?? null,
    })),
    protocolText: `Демонстрационный протокол заседания «${meeting.title}».`,
  };
}

export function meetingPendingCount(state: DemoState) {
  const pending = state.meetings.filter((meeting) => meeting.status === 'SCHEDULING');
  return {
    count: pending.length,
    items: pending.map((meeting) => ({ id: meeting.id, title: meeting.title, status: meeting.status })),
  };
}
