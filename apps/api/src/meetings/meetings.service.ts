import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  BoardMeetingResponseType,
  BoardMeetingStatus,
  UserRole,
} from '@prisma/client';
import type {
  AppointSecretaryDto,
  BoardMeetingEvidencePackage,
  BoardMeetingResponseDto,
  CreateBoardMeetingDto,
  ScheduleBoardMeetingDto,
  UploadMeetingDocumentDto,
} from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';

const MS_MINUTE = 60_000;

function sameMoment(a: Date | null | undefined, b: Date | string | null | undefined): boolean {
  if (!a || !b) return false;
  return Math.abs(a.getTime() - new Date(b).getTime()) < MS_MINUTE;
}

interface MeetingWithRelations {
  id: string;
  proposedAt: Date | null;
  consensusDate: Date | null;
  status: BoardMeetingStatus;
  scheduledAt: Date | null;
  secretaryId: string | null;
  createdById: string;
  participants: Array<{ userId: string }>;
  responses: Array<{
    userId: string;
    type: BoardMeetingResponseType;
    agreedToAt: Date | null;
    proposedAt: Date | null;
    createdAt: Date;
  }>;
  documents?: Array<{ id: string }>;
}

@Injectable()
export class MeetingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Текущая дата, с которой предлагается согласиться: последнее предложение или дата инициатора. */
  private candidate(meeting: Pick<MeetingWithRelations, 'responses' | 'proposedAt'>): Date | null {
    const proposals = meeting.responses
      .filter((response) => response.type === BoardMeetingResponseType.PROPOSE_DATE && response.proposedAt)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return proposals[0]?.proposedAt ?? meeting.proposedAt;
  }

  private stats(meeting: MeetingWithRelations) {
    const currentCandidate = this.candidate(meeting);
    const agreedCount = meeting.responses.filter((response) =>
      response.type === BoardMeetingResponseType.CONFIRM
        ? sameMoment(response.agreedToAt, currentCandidate)
        : sameMoment(response.proposedAt, currentCandidate),
    ).length;
    return {
      currentCandidateAt: currentCandidate?.toISOString() ?? null,
      respondedCount: meeting.responses.length,
      participantCount: meeting.participants.length,
      agreedCount,
    };
  }

  private async recomputeConsensus(meetingId: string): Promise<void> {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id: meetingId },
      include: { participants: true, responses: true },
    });
    if (!meeting || meeting.status !== BoardMeetingStatus.SCHEDULING) return;

    const candidateDate = this.candidate(meeting);
    const agreedCount = meeting.responses.filter((response) =>
      response.type === BoardMeetingResponseType.CONFIRM
        ? sameMoment(response.agreedToAt, candidateDate)
        : sameMoment(response.proposedAt, candidateDate),
    ).length;
    const allAgreed =
      Boolean(candidateDate) &&
      meeting.participants.length > 0 &&
      agreedCount === meeting.participants.length;

    await this.prisma.boardMeeting.update({
      where: { id: meetingId },
      data: allAgreed
        ? {
            status: BoardMeetingStatus.AGREED,
            consensusDate: candidateDate,
            agreedAt: new Date(),
          }
        : { status: BoardMeetingStatus.SCHEDULING, consensusDate: null, agreedAt: null },
    });
  }

  private async load(id: string): Promise<MeetingWithRelations> {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: { participants: true, responses: true, documents: true },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    return meeting as MeetingWithRelations;
  }

  async create(userId: string, dto: CreateBoardMeetingDto) {
    const board = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: [UserRole.CHAIRMAN, UserRole.BOARD_MEMBER] } },
      select: { id: true },
    });
    const participantIds = new Set([...board.map((user) => user.id), userId]);
    const proposedAt = dto.proposedAt ? new Date(dto.proposedAt) : null;

    const meeting = await this.prisma.boardMeeting.create({
      data: {
        title: dto.title,
        agenda: dto.agenda,
        proposedAt,
        createdById: userId,
        participants: { create: [...participantIds].map((id) => ({ userId: id })) },
        responses: {
          create: {
            userId,
            type: BoardMeetingResponseType.CONFIRM,
            agreedToAt: proposedAt,
          },
        },
      },
    });
    await this.recomputeConsensus(meeting.id);
    return this.get(meeting.id);
  }

  async list() {
    const meetings = await this.prisma.boardMeeting.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { fullName: true } },
        secretary: { select: { fullName: true } },
        participants: { include: { user: { select: { fullName: true, role: true } } } },
        responses: { include: { user: { select: { fullName: true } } } },
        documents: { include: { uploadedBy: { select: { fullName: true } } } },
      },
    });
    return meetings.map((meeting) => ({ ...meeting, ...this.stats(meeting as MeetingWithRelations) }));
  }

  async get(id: string) {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: {
        createdBy: { select: { fullName: true } },
        secretary: { select: { fullName: true } },
        participants: { include: { user: { select: { fullName: true, role: true } } } },
        responses: { include: { user: { select: { fullName: true } } } },
        documents: { include: { uploadedBy: { select: { fullName: true } } } },
      },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    return { ...meeting, ...this.stats(meeting as MeetingWithRelations) };
  }

  /** Подтвердить CURRENT-дату или предложить другую. Повторный ответ заменяет предыдущий. */
  async respond(id: string, userId: string, dto: BoardMeetingResponseDto) {
    const meeting = await this.load(id);
    if (meeting.status !== BoardMeetingStatus.SCHEDULING) {
      throw new BadRequestException('Согласование уже завершено');
    }
    if (!meeting.participants.some((participant) => participant.userId === userId)) {
      throw new ForbiddenException('Вы не являетесь участником этого заседания');
    }

    const currentCandidate = this.candidate(meeting);
    if (dto.type === BoardMeetingResponseType.CONFIRM && !dto.agreedToAt && !currentCandidate) {
      throw new BadRequestException('Нет даты, с которой можно согласиться');
    }
    const agreedToAt =
      dto.type === BoardMeetingResponseType.CONFIRM
        ? new Date(dto.agreedToAt ?? (currentCandidate as Date))
        : null;

    await this.prisma.boardMeetingResponse.upsert({
      where: { meetingId_userId: { meetingId: id, userId } },
      create: {
        meetingId: id,
        userId,
        type: dto.type,
        agreedToAt,
        proposedAt: dto.proposedAt ? new Date(dto.proposedAt) : null,
        comment: dto.comment ?? null,
      },
      update: {
        type: dto.type,
        agreedToAt,
        proposedAt: dto.proposedAt ? new Date(dto.proposedAt) : null,
        comment: dto.comment ?? null,
      },
    });
    await this.recomputeConsensus(id);
    return this.get(id);
  }

  /** Зафиксировать дату, время и место после достижения согласия. */
  async schedule(id: string, userId: string, role: UserRole, dto: ScheduleBoardMeetingDto) {
    const meeting = await this.load(id);
    if (meeting.status !== BoardMeetingStatus.AGREED) {
      throw new BadRequestException('Сначала участники должны согласовать дату');
    }
    if (meeting.createdById !== userId && role !== UserRole.ADMIN) {
      throw new ForbiddenException('Дату и место фиксирует инициатор заседания');
    }
    if (!sameMoment(meeting.consensusDate, dto.scheduledAt)) {
      throw new BadRequestException('Укажите согласованную дату заседания');
    }

    return this.prisma.boardMeeting.update({
      where: { id },
      data: {
        status: BoardMeetingStatus.SCHEDULED,
        scheduledAt: new Date(dto.scheduledAt),
        place: dto.place,
      },
    });
  }

  async hold(id: string) {
    const meeting = await this.load(id);
    if (meeting.status !== BoardMeetingStatus.SCHEDULED) {
      throw new BadRequestException('Заседание не было назначено');
    }
    return this.prisma.boardMeeting.update({
      where: { id },
      data: { status: BoardMeetingStatus.HELD, heldAt: new Date() },
    });
  }

  /** Председатель (или инициатор) назначает секретаря заседания. */
  async appointSecretary(id: string, callerId: string, role: UserRole, dto: AppointSecretaryDto) {
    const meeting = await this.load(id);
    if (role !== UserRole.CHAIRMAN && meeting.createdById !== callerId) {
      throw new ForbiddenException('Секретаря назначает председатель или инициатор заседания');
    }
    const secretary = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!secretary) throw new NotFoundException('Пользователь не найден');

    return this.prisma.boardMeeting.update({
      where: { id },
      data: { secretaryId: dto.userId },
      include: { secretary: { select: { fullName: true } } },
    });
  }

  /** Секретарь загружает сканы/протокол после проведения заседания. */
  async addDocument(id: string, userId: string, dto: UploadMeetingDocumentDto) {
    const meeting = await this.load(id);
    if (meeting.status !== BoardMeetingStatus.HELD) {
      throw new BadRequestException('Документы загружаются после проведения заседания');
    }
    if (meeting.secretaryId !== userId) {
      throw new ForbiddenException('Документы загружает назначенный секретарь');
    }
    return this.prisma.boardMeetingDocument.create({
      data: {
        meetingId: id,
        uploadedById: userId,
        title: dto.title,
        fileUrl: dto.fileUrl,
      },
    });
  }

  /** Сколько действий требует от пользователя заседаний (для бейджа на вкладке). */
  async pendingForUser(userId: string) {
    const meetings = await this.prisma.boardMeeting.findMany({
      include: { participants: true, responses: true, documents: true },
    });
    const items: Array<{ id: string; title: string; reason: string }> = [];

    for (const meeting of meetings) {
      const typed = meeting as MeetingWithRelations;
      const isParticipant = typed.participants.some((item) => item.userId === userId);
      const myResponse = typed.responses.find((item) => item.userId === userId);
      const candidate = this.candidate(typed);

      if (typed.status === BoardMeetingStatus.SCHEDULING && isParticipant) {
        const agreedWithCandidate = myResponse
          ? myResponse.type === BoardMeetingResponseType.CONFIRM
            ? sameMoment(myResponse.agreedToAt, candidate)
            : sameMoment(myResponse.proposedAt, candidate)
          : false;
        const needs = !myResponse || !agreedWithCandidate;
        if (needs) {
          items.push({ id: typed.id, title: meeting.title, reason: 'Нужно подтвердить или предложить дату' });
        }
      }
      if (typed.status === BoardMeetingStatus.AGREED && typed.createdById === userId && !typed.scheduledAt) {
        items.push({ id: typed.id, title: meeting.title, reason: 'Нужно зафиксировать дату и место' });
      }
      if (typed.status === BoardMeetingStatus.HELD && typed.secretaryId === userId && !meeting.documents.length) {
        items.push({ id: typed.id, title: meeting.title, reason: 'Нужно загрузить протокол и документы' });
      }
    }
    return { count: items.length, items };
  }

  async evidence(id: string): Promise<BoardMeetingEvidencePackage> {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: {
        createdBy: { select: { fullName: true } },
        secretary: { select: { fullName: true } },
        participants: {
          include: {
            user: {
              select: {
                fullName: true,
                role: true,
                isMember: true,
                isOwnerNonMember: true,
                isStaff: true,
              },
            },
          },
        },
        responses: { include: { user: { select: { fullName: true } } } },
        documents: { include: { uploadedBy: { select: { fullName: true } } } },
      },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    const stats = this.stats(meeting as MeetingWithRelations);

    const participants = meeting.participants.map((participant) => {
      const response = meeting.responses.find((item) => item.userId === participant.userId);
      return {
        fullName: participant.user.fullName,
        role: participant.user.role,
        flags: {
          isMember: participant.user.isMember,
          isOwnerNonMember: participant.user.isOwnerNonMember,
          isStaff: participant.user.isStaff,
        },
        response: response
          ? {
              type: response.type as 'CONFIRM' | 'PROPOSE_DATE',
              agreedToAt: response.agreedToAt?.toISOString() ?? null,
              proposedAt: response.proposedAt?.toISOString() ?? null,
              comment: response.comment,
              createdAt: response.createdAt.toISOString(),
            }
          : null,
      };
    });

    const iso = (date: Date | null) => date?.toISOString() ?? null;
    return {
      generatedAt: new Date().toISOString(),
      disclaimer:
        'Электронное согласование даты и повестки фиксируется в системе. Для юридической силы протокола заседания правления требуется подписание протокола уполномоченными лицами (при необходимости — УКЭП).',
      meeting: {
        id: meeting.id,
        title: meeting.title,
        agenda: meeting.agenda,
        status: meeting.status,
        createdAt: meeting.createdAt.toISOString(),
        createdBy: meeting.createdBy.fullName,
        proposedAt: iso(meeting.proposedAt),
        consensusDate: iso(meeting.consensusDate),
        agreedAt: iso(meeting.agreedAt),
        scheduledAt: iso(meeting.scheduledAt),
        place: meeting.place,
        heldAt: iso(meeting.heldAt),
        secretary: meeting.secretary?.fullName ?? null,
      },
      documents: meeting.documents.map((document) => ({
        title: document.title,
        fileUrl: document.fileUrl,
        uploadedBy: document.uploadedBy.fullName,
        createdAt: document.createdAt.toISOString(),
      })),
      participants,
      protocolText:
        `Протокол заседания правления: ${meeting.title}. ` +
        `Повестка: ${meeting.agenda}. ` +
        `Инициатор: ${meeting.createdBy.fullName}. ` +
        `Участников: ${stats.participantCount}; ответили: ${stats.respondedCount}; согласились: ${stats.agreedCount}. ` +
        `Согласованная дата: ${meeting.consensusDate?.toLocaleString('ru-RU') ?? 'не достигнута'}. ` +
        `Назначенное время: ${meeting.scheduledAt?.toLocaleString('ru-RU') ?? 'не зафиксировано'}. ` +
        `Место: ${meeting.place ?? 'не зафиксировано'}. ` +
        `Секретарь: ${meeting.secretary?.fullName ?? 'не назначен'}. ` +
        `Документов загружено: ${meeting.documents.length}. ` +
        `Статус: ${meeting.status}.`,
    };
  }
}
