import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BoardMeetingStatus, BoardMeetingResponseType, UserRole } from '@prisma/client';
import type {
  BoardMeetingResponseDto,
  BoardMeetingEvidencePackage,
  CreateBoardMeetingDto,
  ScheduleBoardMeetingDto,
} from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';

function sameMoment(a: Date | null, b: string | null): boolean {
  if (!a || !b) return false;
  return Math.abs(a.getTime() - new Date(b).getTime()) < 60_000;
}

@Injectable()
export class MeetingsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateBoardMeetingDto) {
    const board = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: [UserRole.CHAIRMAN, UserRole.BOARD_MEMBER] } },
      select: { id: true },
    });
    const participantIds = new Set([...board.map((user) => user.id), userId]);

    return this.prisma.boardMeeting.create({
      data: {
        title: dto.title,
        agenda: dto.agenda,
        proposedAt: dto.proposedAt ? new Date(dto.proposedAt) : null,
        createdById: userId,
        participants: {
          create: [...participantIds].map((id) => ({ userId: id })),
        },
        responses: {
          create: { userId, type: BoardMeetingResponseType.CONFIRM },
        },
      },
      include: { participants: true, responses: true },
    });
  }

  list() {
    return this.prisma.boardMeeting.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { fullName: true } },
        participants: { include: { user: { select: { fullName: true, role: true } } } },
        responses: { include: { user: { select: { fullName: true } } } },
      },
    });
  }

  async get(id: string) {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: {
        createdBy: { select: { fullName: true } },
        participants: { include: { user: { select: { fullName: true, role: true } } } },
        responses: { include: { user: { select: { fullName: true } } } },
      },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    return meeting;
  }

  /** Участник подтверждает участие или предлагает другую дату. */
  async respond(id: string, userId: string, dto: BoardMeetingResponseDto) {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: { participants: true },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    if (meeting.status !== BoardMeetingStatus.SCHEDULING) {
      throw new BadRequestException('Заседание уже согласовано');
    }
    if (!meeting.participants.some((participant) => participant.userId === userId)) {
      throw new ForbiddenException('Вы не являетесь участником этого заседания');
    }

    return this.prisma.boardMeetingResponse.upsert({
      where: { meetingId_userId: { meetingId: id, userId } },
      create: {
        meetingId: id,
        userId,
        type: dto.type,
        proposedAt: dto.proposedAt ? new Date(dto.proposedAt) : null,
        comment: dto.comment ?? null,
      },
      update: {
        type: dto.type,
        proposedAt: dto.proposedAt ? new Date(dto.proposedAt) : null,
        comment: dto.comment ?? null,
      },
    });
  }

  /** Фиксирование согласованных даты, времени и места. */
  async schedule(id: string, userId: string, role: UserRole, dto: ScheduleBoardMeetingDto) {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: { participants: true, responses: true },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    if (meeting.status !== BoardMeetingStatus.SCHEDULING) {
      throw new BadRequestException('Дата уже зафиксирована');
    }
    if (meeting.createdById !== userId && role !== UserRole.ADMIN) {
      throw new ForbiddenException('Дату и место фиксирует инициатор заседания');
    }
    if (meeting.responses.length < meeting.participants.length) {
      throw new BadRequestException('Не все участники ответили на предложение');
    }

    const options = meeting.responses
      .filter((response) => response.type === BoardMeetingResponseType.PROPOSE_DATE)
      .map((response) => response.proposedAt);
    const candidates = meeting.proposedAt
      ? [meeting.proposedAt, ...options.filter(Boolean)]
      : options.filter(Boolean);
    if (candidates.length && !candidates.some((candidate) => sameMoment(candidate, dto.scheduledAt))) {
      throw new BadRequestException(
        'Укажите одну из согласованных дат: предложенную инициатором или участниками',
      );
    }

    return this.prisma.boardMeeting.update({
      where: { id },
      data: {
        status: BoardMeetingStatus.SCHEDULED,
        scheduledAt: new Date(dto.scheduledAt),
        place: dto.place,
        agreedAt: new Date(),
      },
    });
  }

  async hold(id: string) {
    const meeting = await this.prisma.boardMeeting.findUnique({ where: { id } });
    if (!meeting) throw new NotFoundException('Заседание не найдено');
    if (meeting.status !== BoardMeetingStatus.SCHEDULED) {
      throw new BadRequestException('Заседание не было согласовано');
    }
    return this.prisma.boardMeeting.update({
      where: { id },
      data: { status: BoardMeetingStatus.HELD, heldAt: new Date() },
    });
  }

  async evidence(id: string): Promise<BoardMeetingEvidencePackage> {
    const meeting = await this.prisma.boardMeeting.findUnique({
      where: { id },
      include: {
        createdBy: { select: { fullName: true } },
        participants: {
          include: {
            user: { select: { fullName: true, role: true, isMember: true } },
          },
        },
        responses: {
          include: { user: { select: { fullName: true } } },
        },
      },
    });
    if (!meeting) throw new NotFoundException('Заседание не найдено');

    const participants = meeting.participants.map((participant) => {
      const response = meeting.responses.find((item) => item.userId === participant.userId);
      return {
        fullName: participant.user.fullName,
        role: participant.user.role,
        isMember: participant.user.isMember,
        response: response
          ? {
              type: response.type as 'CONFIRM' | 'PROPOSE_DATE',
              proposedAt: response.proposedAt?.toISOString() ?? null,
              comment: response.comment,
              createdAt: response.createdAt.toISOString(),
            }
          : null,
      };
    });

    const iso = (date: Date | null) => date?.toISOString() ?? null;
    const confirmed = participants.filter((item) => item.response?.type === 'CONFIRM').length;
    const proposed = participants.filter((item) => item.response?.type === 'PROPOSE_DATE').length;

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
        scheduledAt: iso(meeting.scheduledAt),
        place: meeting.place,
        agreedAt: iso(meeting.agreedAt),
        heldAt: iso(meeting.heldAt),
      },
      participants,
      protocolText:
        `Протокол заседания правления: ${meeting.title}. ` +
        `Повестка: ${meeting.agenda}. ` +
        `Инициатор: ${meeting.createdBy.fullName}. ` +
        `Участников: ${participants.length}; подтвердили участие: ${confirmed}, предложили другую дату: ${proposed}. ` +
        `Согласованное время: ${meeting.scheduledAt?.toLocaleString('ru-RU') ?? 'не зафиксировано'}. ` +
        `Место: ${meeting.place ?? 'не зафиксировано'}. ` +
        `Статус: ${meeting.status}.`,
    };
  }
}
