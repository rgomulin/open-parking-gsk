import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DEFAULT_QUORUM_PERCENT, calcVoteWeight, isSpotEligible } from '@gsk/shared';
import type {
  AddPollOptionDto,
  AddPollQuestionDto,
  CreatePollDto,
  PollRegistry,
  PollRegistryRow,
  PollStatusDto,
  UpdatePollDto,
} from '@gsk/shared';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { buildProtocolPdf } from './protocol-pdf';
import { VotingService } from './voting.service';

@Injectable()
export class PollAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly voting: VotingService,
  ) {}

  list() {
    return this.prisma.poll.findMany({
      include: { questions: { orderBy: { order: 'asc' }, include: { options: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  detail(id: string) {
    return this.findPoll(id);
  }

  private findPoll(id: string) {
    return this.prisma.poll.findUnique({
      where: { id },
      include: { questions: { orderBy: { order: 'asc' }, include: { options: true } } },
    });
  }

  async create(dto: CreatePollDto) {
    return this.prisma.poll.create({
      data: {
        title: dto.title,
        description: dto.description ?? null,
        voterScope: dto.voterScope,
        quorumPercent: new Prisma.Decimal(dto.quorumPercent ?? DEFAULT_QUORUM_PERCENT),
        startsAt: dto.startsAt,
        endsAt: dto.endsAt,
        status: 'DRAFT',
        questions: {
          create: dto.questions.map((question, index) => ({
            text: question.text,
            order: index + 1,
            options: { create: question.options.map((text) => ({ text })) },
          })),
        },
      },
      include: { questions: { include: { options: true } } },
    });
  }

  async update(id: string, dto: UpdatePollDto) {
    const poll = await this.findPoll(id);
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status === 'CLOSED') {
      throw new BadRequestException('Завершённое голосование нельзя редактировать');
    }
    return this.prisma.poll.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.voterScope !== undefined ? { voterScope: dto.voterScope } : {}),
        ...(dto.quorumPercent !== undefined
          ? { quorumPercent: new Prisma.Decimal(dto.quorumPercent) }
          : {}),
        ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt } : {}),
        ...(dto.endsAt !== undefined ? { endsAt: dto.endsAt } : {}),
      },
      include: { questions: { include: { options: true } } },
    });
  }

  /** DRAFT → ACTIVE → CLOSED; обратный переход разрешён только для переоткрытия. */
  async changeStatus(id: string, dto: PollStatusDto) {
    const poll = await this.findPoll(id);
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status === dto.status) return poll;
    if (poll.status === 'CLOSED' && dto.status !== 'ACTIVE') {
      throw new BadRequestException('Завершённое голосование нельзя вернуть в черновик');
    }
    if (dto.status === 'ACTIVE') {
      if (poll.endsAt.getTime() <= Date.now()) {
        throw new BadRequestException('Нельзя открыть собрание с истёкшей датой окончания');
      }
      if (poll.questions.length === 0) {
        throw new BadRequestException('Добавьте хотя бы один вопрос повестки');
      }
    }
    const updated = await this.prisma.poll.update({
      where: { id },
      data: { status: dto.status },
      include: { questions: { include: { options: true } } },
    });
    return updated;
  }

  async remove(id: string): Promise<{ id: string }> {
    const poll = await this.findPoll(id);
    if (!poll) throw new NotFoundException('Голосование не найдено');
    // Vote не имеет каскадного удаления в схеме — сначала удаляем голоса.
    await this.prisma.$transaction(async (tx) => {
      await tx.vote.deleteMany({ where: { pollId: id } });
      await tx.poll.delete({ where: { id } });
    });
    return { id };
  }

  async addQuestion(id: string, dto: AddPollQuestionDto) {
    const poll = await this.findPoll(id);
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status !== 'DRAFT') {
      throw new BadRequestException('Повестку можно менять только в черновике');
    }
    return this.prisma.pollQuestion.create({
      data: {
        pollId: id,
        text: dto.text,
        order: (poll.questions.at(-1)?.order ?? 0) + 1,
        options: { create: dto.options.map((text) => ({ text })) },
      },
      include: { options: true },
    });
  }

  async addOption(id: string, questionId: string, dto: AddPollOptionDto) {
    const question = await this.prisma.pollQuestion.findUnique({ where: { id: questionId } });
    if (!question || question.pollId !== id) throw new NotFoundException('Вопрос не найден');
    const poll = await this.findPoll(id);
    if (poll?.status !== 'DRAFT') {
      throw new BadRequestException('Варианты ответа можно менять только в черновике');
    }
    return this.prisma.pollOption.create({
      data: { questionId, text: dto.text },
    });
  }

  /** Реестр решений: по одной строке на допущенное к собранию место. */
  async registry(pollId: string): Promise<PollRegistry> {
    const [poll, results, settings, spots, proxyDocuments] = await Promise.all([
      this.prisma.poll.findUnique({
        where: { id: pollId },
        include: {
          questions: { orderBy: { order: 'asc' } },
          votes: {
            include: {
              option: { select: { text: true } },
              voter: { select: { fullName: true } },
            },
          },
        },
      }),
      this.voting.results(pollId),
      this.prisma.systemSettings.findUnique({ where: { id: 1 } }),
      this.prisma.parkingSpot.findMany({
        include: { owner: true },
        orderBy: { number: 'asc' },
      }),
      this.prisma.proxyDocument.findMany({
        select: { id: true, agentFullName: true, token: true, isApproved: true },
      }),
    ]);
    if (!poll) throw new NotFoundException('Голосование не найдено');

    const proxyById = new Map(proxyDocuments.map((proxy) => [proxy.id, proxy]));
    const eligible = spots.filter((spot) => isSpotEligible(spot.owner, poll.voterScope));
    const rows: PollRegistryRow[] = eligible.map((spot) => {
      const spotVotes = poll.votes.filter((vote) => vote.spotId === spot.id);
      const firstVote = spotVotes[0];
      const voter = firstVote?.voter;
      const proxy = firstVote?.proxyId ? proxyById.get(firstVote.proxyId) : undefined;
      const votedBy = !firstVote
        ? '—'
        : proxy
          ? `Представитель: ${proxy.agentFullName} по доверенности (скан подтверждён: ${proxy.isApproved ? 'Да' : 'Нет'})`
          : voter?.fullName === spot.owner.fullName
            ? 'сам'
            : (voter?.fullName ?? '—');
      const decisions = poll.questions.map((question) => {
        const vote = spotVotes.find((item) => item.questionId === question.id);
        return vote ? vote.option.text : 'Не голосовал';
      });
      return {
        spotNumber: spot.number,
        areaSqm: spot.areaSqm.toNumber(),
        ownerName: spot.owner.fullName,
        ownerStatus: spot.owner.isMember ? 'Член ГСК' : 'Собственник-нечлен',
        rightDocument:
          spot.owner.egrnDetails?.trim() || 'Член ГСК, реестр членов кооператива',
        voterName: votedBy,
        proxyNumber: proxy ? proxy.token.slice(0, 8).toUpperCase() : null,
        decisions,
        totalWeight:
          firstVote?.weightSnapshot.toNumber() ??
          calcVoteWeight(results.voteWeightMode, spot.areaSqm.toNumber(), 1),
        votedAt: firstVote?.votedAt.toISOString() ?? null,
        ipAddress: firstVote?.ipAddress ?? null,
      };
    });

    return {
      poll: results,
      gskName: settings?.gskName ?? 'ГСК',
      rows,
      generatedAt: new Date().toISOString(),
    };
  }

  /** Выгрузка реестра решений в .xlsx (SheetJS). */
  async exportRegistry(pollId: string): Promise<Buffer> {
    const registry = await this.registry(pollId);
    const questionHeaders = registry.poll.questions.map(
      (question, index) => `Решение: ${question.text} (вопрос ${index + 1})`,
    );
    const headers = [
      'Номер места',
      'Площадь (м²)',
      'ФИО собственника',
      'Статус',
      'Документ о праве',
      'Кто голосовал',
      ...questionHeaders,
      'Вес голоса',
      'Дата и время голоса',
      'IP-адрес',
    ];
    const body = registry.rows.map((row) => [
      row.spotNumber,
      row.areaSqm,
      row.ownerName,
      row.ownerStatus,
      row.rightDocument,
      row.voterName ?? '—',
      ...row.decisions,
      row.totalWeight,
      row.votedAt ? row.votedAt.replace('T', ' ').slice(0, 19) : '—',
      row.ipAddress ?? '—',
    ]);
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...body]);
    sheet['!cols'] = [
      14, 14, 32, 22, 40, 34,
      ...questionHeaders.map(() => 28),
      14, 22, 18,
    ].map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Реестр решений');
    return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
  }

  /** Проект протокола общего собрания (pdfmake, кириллица, печатная вёрстка). */
  async protocolPdf(pollId: string): Promise<Buffer> {
    const [registry, settings] = await Promise.all([
      this.registry(pollId),
      this.prisma.systemSettings.findUnique({ where: { id: 1 } }),
    ]);
    const { poll, gskName } = registry;
    const quorum = poll.quorum;
    const unit = quorum.unit === 'm2' ? 'м²' : 'мест';
    const format = (value: number) =>
      new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value);

    const agenda = poll.questions.flatMap((question, index) => [
      {
        text: `${index + 1}. ${question.text}`,
        style: 'question',
        margin: [0, 12, 0, 5] as [number, number, number, number],
      },
      {
        table: {
          headerRows: 1,
          widths: ['*', 70, 70, 80],
          body: [
            ['Вариант ответа', 'Голосов', 'Вес', 'Доля'],
            ...question.options.map((option) => [
              option.text,
              String(option.voteCount),
              `${format(option.weight)} ${unit}`,
              `${format(option.percent)}%`,
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
      },
    ]);

    return buildProtocolPdf({
      pageSize: 'A4',
      pageMargins: [50, 50, 50, 50],
      content: [
        { text: gskName, style: 'header' },
        {
          text: `ИНН ${settings?.inn ?? '—'}${settings?.kpp ? ` / КПП ${settings.kpp}` : ''}`,
          style: 'subheader',
        },
        { text: 'ПРОЕКТ ПРОТОКОЛА ОБЩЕГО СОБРАНИЯ', style: 'title' },
        { text: poll.title, style: 'subtitle' },
        {
          table: {
            widths: [130, '*'],
            body: [
              ['Форма проведения', 'Заочная с применением электронных технических средств'],
              [
                'Круг голосующих',
                poll.voterScope === 'MEMBERS_ONLY'
                  ? 'Только члены ГСК (338-ФЗ)'
                  : 'Все собственники машино-мест (члены и нечлены ГСК)',
              ],
              [
                'Период голосования',
                `${poll.startsAt.replace('T', ' ').slice(0, 16)} — ${poll.endsAt.replace('T', ' ').slice(0, 16)}`,
              ],
              ['Порог кворума', `${format(poll.quorumPercent)}%`],
            ],
          },
          layout: 'lightHorizontalLines',
          margin: [0, 10, 0, 10] as [number, number, number, number],
        },
        { text: 'Повестка дня и итоги голосования', style: 'section' },
        ...agenda,
        { text: 'Кворум собрания', style: 'section', margin: [0, 16, 0, 5] as [number, number, number, number] },
        {
          table: {
            widths: ['*', 120],
            body: [
              ['Показатель', 'Значение'],
              ['Всего голосов (допущено к собранию)', `${format(quorum.totalWeight)} ${unit}`],
              ['Приняло участие', `${format(quorum.votedWeight)} ${unit}`],
              ['Явка', `${format(quorum.participationPercent)}%`],
              ['Кворум', quorum.reached ? 'достигнут' : 'не достигнут'],
            ],
          },
          layout: 'lightHorizontalLines',
        },
        {
          text: 'Решения считаются принятыми при соблюдении кворума и большинства голосов по вопросу. Настоящий проект подлежит утверждению общим собранием и подписанию председателем и секретарём собрания.',
          margin: [0, 14, 0, 30] as [number, number, number, number],
          fontSize: 9,
        },
        {
          columns: [
            { text: 'Председатель собрания ______________ / ______________' },
            { text: 'Секретарь собрания ______________ / ______________' },
          ],
          columnGap: 20,
        },
      ],
      styles: {
        header: { fontSize: 14, bold: true, alignment: 'center', margin: [0, 0, 0, 4] },
        subheader: { fontSize: 9, alignment: 'center', color: '#555555', margin: [0, 0, 0, 14] },
        title: { fontSize: 15, bold: true, alignment: 'center', margin: [0, 8, 0, 4] },
        subtitle: { fontSize: 11, alignment: 'center', margin: [0, 0, 0, 10] },
        section: { fontSize: 12, bold: true },
        question: { fontSize: 10, bold: true },
      },
      footer: (currentPage: number, pageCount: number) => ({
        text: `Страница ${currentPage} из ${pageCount}`,
        alignment: 'center',
        fontSize: 8,
        color: '#777777',
        margin: [0, 10, 0, 0] as [number, number, number, number],
      }),
    });
  }
}
