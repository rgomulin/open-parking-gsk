import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole, VoteAuditAction } from '@prisma/client';
import {
  buildBallotCanonical,
  calcVoteWeight,
  calculateQuorum,
  isGskMember,
  isOwner,
  isSpotEligible,
  optionPercent,
  optionResultWeight,
} from '@gsk/shared';
import type {
  BallotPreview,
  BallotQueryDto,
  BallotSpot,
  BatchVoteDto,
  CastVoteDto,
  EvidencePackage,
  MemberEvidencePackage,
  PersonFlags,
  PollResultsView,
  QuorumResult,
} from '@gsk/shared';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  BallotSignatureVerifier,
  type VerifySignatureResult,
} from './signatures/ballot-signature.verifier';

interface ValidatedBallot {
  pollId: string;
  questionId: string;
  optionId: string;
  spotId: string;
  ownerId: string;
  voterId: string;
  proxyId: string | null;
  weight: number;
  canonical: string;
  hash: string;
}

@Injectable()
export class VotingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verifier: BallotSignatureVerifier,
  ) {}

  /** Сервер отдаёт канонический текст и его хеш — клиент подписывает именно их. */
  async getBallot(
    userId: string,
    flags: PersonFlags,
    pollId: string,
    query: BallotQueryDto,
  ): Promise<BallotPreview> {
    const ballot = await this.validateBallot(userId, flags, pollId, query);
    return {
      spotId: ballot.spotId,
      ownerId: ballot.ownerId,
      weight: ballot.weight,
      canonical: ballot.canonical,
      hash: ballot.hash,
    };
  }

  async castVote(
    userId: string,
    flags: PersonFlags,
    pollId: string,
    dto: CastVoteDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ballot = await this.validateBallot(userId, flags, pollId, dto);

    if (dto.ballotHash !== ballot.hash) {
      await this.audit(pollId, userId, VoteAuditAction.SIGNATURE_REJECTED, {
        detail: 'Хеш бюллетеня не совпадает с расчётным',
        ballotHash: dto.ballotHash,
        ipAddress,
        userAgent,
      });
      throw new BadRequestException('Хеш бюллетеня не совпадает с серверным');
    }

    const verification = await this.verifier.verify({
      ballotHash: dto.ballotHash,
      signature: dto.signature,
      certificate: dto.certificate,
      timestampToken: dto.timestampToken,
    });
    if (!verification.verified) {
      await this.audit(pollId, userId, VoteAuditAction.SIGNATURE_REJECTED, {
        detail: verification.reason ?? 'Подпись не прошла проверку',
        ballotHash: dto.ballotHash,
        ipAddress,
        userAgent,
      });
      throw new BadRequestException(`Подпись не принята: ${verification.reason ?? 'ошибка проверки'}`);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const vote = await tx.vote.create({
          data: {
            pollId,
            questionId: ballot.questionId,
            optionId: ballot.optionId,
            spotId: ballot.spotId,
            ownerId: ballot.ownerId,
            voterId: ballot.voterId,
            proxyId: ballot.proxyId,
            weightSnapshot: new Prisma.Decimal(ballot.weight),
            ipAddress: ipAddress ?? null,
          },
        });
        await tx.voteSignature.create({
          data: {
            voteId: vote.id,
            ballotCanonical: ballot.canonical,
            ballotHash: ballot.hash,
            signature: dto.signature,
            certificate: dto.certificate,
            timestampToken: dto.timestampToken ?? null,
            signerName: verification.signerName ?? dto.signerName ?? null,
            signerSnils: verification.signerSnils ?? dto.signerSnils ?? null,
            method: verification.method,
            verificationMode: verification.verificationMode,
            isVerified: true,
          },
        });
        await tx.voteAuditLog.create({
          data: {
            pollId,
            userId,
            action: VoteAuditAction.VOTE_CAST,
            detail: `Голос принят, вес ${ballot.weight.toFixed(2)}, режим проверки ${verification.verificationMode}`,
            ballotHash: ballot.hash,
            ipAddress: ipAddress ?? null,
            userAgent: userAgent ?? null,
          },
        });
        return vote;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await this.audit(pollId, userId, VoteAuditAction.VOTE_REJECTED, {
          detail: 'Повторный голос по тому же вопросу и месту',
          ballotHash: ballot.hash,
          ipAddress,
          userAgent,
        });
        throw new ConflictException('По этому вопросу вы уже проголосовали');
      }
      throw error;
    }
  }

  /**
   * Места, за которые пользователь может голосовать: свои + подтверждённые
   * входящие доверенности. Используется в кабинете для выбора места/представителя.
   */
  async myBallotSpots(
    userId: string,
    flags: PersonFlags,
    pollId: string,
  ): Promise<BallotSpot[]> {
    const poll = await this.prisma.poll.findUnique({ where: { id: pollId } });
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status !== 'ACTIVE') throw new BadRequestException('Голосование не активно');
    if (poll.voterScope === 'MEMBERS_ONLY' && !isGskMember(flags)) {
      throw new ForbiddenException('Голосование доступно только членам ГСК');
    }
    if (!isOwner(flags) && poll.voterScope === 'ALL_OWNERS') {
      // Представитель без своего места может голосовать только по доверенности.
      const hasProxy = await this.prisma.proxyDocument.count({
        where: {
          agentId: userId,
          isApproved: true,
          validUntil: { gte: new Date() },
        },
      });
      if (!hasProxy) {
        throw new ForbiddenException('В голосовании участвуют только члены ГСК и собственники');
      }
    }

    const proxies = await this.prisma.proxyDocument.findMany({
      where: {
        agentId: userId,
        isApproved: true,
        validUntil: { gte: new Date() },
      },
    });
    const proxyByPrincipal = new Map(proxies.map((proxy) => [proxy.principalId, proxy]));
    const principalIds = [...proxyByPrincipal.keys()];
    const spots = await this.prisma.parkingSpot.findMany({
      where: {
        OR: [{ ownerId: userId }, { ownerId: { in: principalIds } }],
      },
      include: {
        owner: {
          select: { fullName: true, isMember: true, isOwnerNonMember: true, isStaff: true },
        },
      },
      orderBy: { number: 'asc' },
    });
    const eligible = spots.filter((spot) => isSpotEligible(spot.owner, poll.voterScope));
    const existingVotes = await this.prisma.vote.findMany({
      where: { pollId, spotId: { in: eligible.map((spot) => spot.id) } },
      select: { spotId: true, questionId: true },
    });
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const mode = (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA';

    return eligible.map((spot) => {
      const proxy = spot.ownerId === userId ? undefined : proxyByPrincipal.get(spot.ownerId);
      return {
        spotId: spot.id,
        spotNumber: spot.number,
        areaSqm: spot.areaSqm.toNumber(),
        ownerId: spot.ownerId,
        ownerName: spot.owner.fullName,
        ownerIsMember: spot.owner.isMember,
        ownerIsOwnerNonMember: spot.owner.isOwnerNonMember,
        proxyId: proxy?.id ?? null,
        proxyNumber: proxy ? proxy.id.slice(0, 8).toUpperCase() : null,
        isMine: spot.ownerId === userId,
        weight: calcVoteWeight(mode, spot.areaSqm.toNumber(), 1),
        votedQuestionIds: existingVotes
          .filter((vote) => vote.spotId === spot.id)
          .map((vote) => vote.questionId),
      };
    });
  }

  /** Итоги собрания: кворум + распределение голосов. Доступно и до закрытия. */
  async results(pollId: string): Promise<PollResultsView> {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { questions: { orderBy: { order: 'asc' }, include: { options: true } } },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');
    const [spots, votes, settings] = await Promise.all([
      this.prisma.parkingSpot.findMany({
        include: {
          owner: {
            select: { isMember: true, isOwnerNonMember: true, isStaff: true },
          },
        },
      }),
      this.prisma.vote.findMany({ where: { pollId } }),
      this.prisma.systemSettings.findUnique({ where: { id: 1 } }),
    ]);
    const voteWeightMode = (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA';
    const quorum = calculateQuorum({
      spots: spots.map((spot) => ({
        id: spot.id,
        areaSqm: spot.areaSqm.toNumber(),
        owner: spot.owner,
      })),
      votes: votes.map((vote) => ({
        spotId: vote.spotId,
        weight: vote.weightSnapshot.toNumber(),
      })),
      voterScope: poll.voterScope,
      voteWeightMode,
      quorumPercent: Number(poll.quorumPercent),
    });

    return {
      pollId: poll.id,
      title: poll.title,
      status: poll.status,
      voterScope: poll.voterScope,
      startsAt: poll.startsAt.toISOString(),
      endsAt: poll.endsAt.toISOString(),
      quorumPercent: Number(poll.quorumPercent),
      voteWeightMode,
      quorum,
      eligibleSpotCount: spots.filter((spot) => isSpotEligible(spot.owner, poll.voterScope)).length,
      votedSpotCount: new Set(votes.map((vote) => vote.spotId)).size,
      questions: poll.questions.map((question) => {
        const questionVotes = votes.filter((vote) => vote.questionId === question.id);
        const votedWeight = questionVotes.reduce(
          (sum, vote) => sum + vote.weightSnapshot.toNumber(),
          0,
        );
        return {
          id: question.id,
          text: question.text,
          options: question.options.map((option) => {
            const result = optionResultWeight(
              questionVotes.map((vote) => ({ optionId: vote.optionId, weight: vote.weightSnapshot.toNumber() })),
              option.id,
            );
            return {
              id: option.id,
              text: option.text,
              voteCount: result.voteCount,
              weight: result.weight,
              percent: optionPercent(result.weight, votedWeight),
            };
          }),
        };
      }),
    };
  }

  /** Голосование по всем выбранным местам в одной транзакции. */
  async castVoteBatch(
    userId: string,
    flags: PersonFlags,
    pollId: string,
    dto: BatchVoteDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<{ count: number }> {
    const ballots: ValidatedBallot[] = [];
    const verifications: VerifySignatureResult[] = [];
    for (const vote of dto.votes) {
      const ballot = await this.validateBallot(userId, flags, pollId, vote);
      if (vote.ballotHash !== ballot.hash) {
        await this.audit(pollId, userId, VoteAuditAction.SIGNATURE_REJECTED, {
          detail: 'Хеш бюллетеня не совпадает с расчётным',
          ballotHash: vote.ballotHash,
          ipAddress,
          userAgent,
        });
        throw new BadRequestException('Хеш бюллетеня не совпадает с серверным');
      }
      const verification = await this.verifier.verify({
        ballotHash: vote.ballotHash,
        signature: vote.signature,
        certificate: vote.certificate,
        timestampToken: vote.timestampToken,
      });
      if (!verification.verified) {
        await this.audit(pollId, userId, VoteAuditAction.SIGNATURE_REJECTED, {
          detail: verification.reason ?? 'Подпись не прошла проверку',
          ballotHash: vote.ballotHash,
          ipAddress,
          userAgent,
        });
        throw new BadRequestException(`Подпись не принята: ${verification.reason ?? 'ошибка проверки'}`);
      }
      ballots.push({ ...ballot });
      verifications.push(verification);
    }

    const duplicates = ballots.filter(
      (ballot, index) =>
        ballots.findIndex((item) => item.questionId === ballot.questionId && item.spotId === ballot.spotId) !==
        index,
    );
    if (duplicates.length > 0) {
      throw new ConflictException('Одно место нельзя использовать дважды по одному вопросу');
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        for (let index = 0; index < ballots.length; index += 1) {
          const ballot = ballots[index];
          const vote = dto.votes[index];
          const verification = verifications[index];
          const created = await tx.vote.create({
            data: {
              pollId,
              questionId: ballot.questionId,
              optionId: ballot.optionId,
              spotId: ballot.spotId,
              ownerId: ballot.ownerId,
              voterId: ballot.voterId,
              proxyId: ballot.proxyId,
              weightSnapshot: new Prisma.Decimal(ballot.weight),
              ipAddress: ipAddress ?? null,
            },
          });
          await tx.voteSignature.create({
            data: {
              voteId: created.id,
              ballotCanonical: ballot.canonical,
              ballotHash: ballot.hash,
              signature: vote.signature,
              certificate: vote.certificate,
              timestampToken: vote.timestampToken ?? null,
              signerName: verification.signerName ?? vote.signerName ?? null,
              signerSnils: verification.signerSnils ?? vote.signerSnils ?? null,
              method: verification.method,
              verificationMode: verification.verificationMode,
              isVerified: true,
            },
          });
          await tx.voteAuditLog.create({
            data: {
              pollId,
              userId,
              action: VoteAuditAction.VOTE_CAST,
              detail:
                ballot.proxyId
                  ? `Голос по доверенности, вес ${ballot.weight.toFixed(2)}`
                  : `Голос принят, вес ${ballot.weight.toFixed(2)}`,
              ballotHash: ballot.hash,
              ipAddress: ipAddress ?? null,
              userAgent: userAgent ?? null,
            },
          });
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await this.audit(pollId, userId, VoteAuditAction.VOTE_REJECTED, {
          detail: 'Повторный голос по тому же вопросу и месту',
          ipAddress,
          userAgent,
        });
        throw new ConflictException('По одному из вопросов вы уже проголосовали');
      }
      throw error;
    }
    return { count: ballots.length };
  }

  /** Пакет доказательств для протокола: бюллетени, подписи, кворум и аудит. */
  async evidencePackage(pollId: string): Promise<EvidencePackage> {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        questions: { orderBy: { order: 'asc' }, include: { options: true } },
        votes: {
          orderBy: { votedAt: 'asc' },
          include: {
            signature: true,
            question: { select: { text: true } },
            option: { select: { text: true } },
            spot: { select: { number: true } },
            voter: { select: { fullName: true } },
            owner: { select: { fullName: true } },
          },
        },
        auditLogs: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');

    const quorum = await this.quorumFor(poll.voterScope, poll.votes, Number(poll.quorumPercent));
    const { totalWeight, votedWeight, quorumPercent, reached } = quorum;

    const ballots = poll.votes
      .filter((vote) => vote.signature)
      .map((vote) => {
        const signature = vote.signature!;
        return {
          voteId: vote.id,
          votedAt: vote.votedAt.toISOString(),
          questionText: vote.question.text,
          optionText: vote.option.text,
          spotNumber: vote.spot.number,
          ownerName: vote.owner.fullName,
          voterName: vote.voter.fullName,
          weight: vote.weightSnapshot.toNumber(),
          ballotHash: signature.ballotHash,
          ballotCanonical: signature.ballotCanonical,
          signature: signature.signature,
          certificate: signature.certificate,
          timestampToken: signature.timestampToken,
          signerName: signature.signerName,
          signerSnils: signature.signerSnils,
          method: signature.method,
          verificationMode: signature.verificationMode,
          isVerified: signature.isVerified,
          verifiedAt: signature.verifiedAt.toISOString(),
        };
      });

    const hasMock = ballots.some((ballot) => ballot.verificationMode === 'MOCK');
    await this.audit(pollId, null, VoteAuditAction.EVIDENCE_EXPORTED, {
      detail: `Выгружен пакет доказательств: ${ballots.length} бюллетеней`,
    });

    return {
      generatedAt: new Date().toISOString(),
      disclaimer: hasMock
        ? 'ДЕМО: подписи проверены мок-верификатором. Пакет демонстрирует структуру доказательств и НЕ является юридически значимым.'
        : 'Подписи проверены через доверенный сервис. Хранить вместе с протоколом общего собрания.',
      poll: {
        id: poll.id,
        title: poll.title,
        voterScope: poll.voterScope,
        quorumPercent,
        status: poll.status,
        startsAt: poll.startsAt.toISOString(),
        endsAt: poll.endsAt.toISOString(),
      },
      questions: poll.questions.map((question) => ({
        id: question.id,
        text: question.text,
        options: question.options.map((option) => ({ id: option.id, text: option.text })),
      })),
      quorum: { totalWeight, votedWeight, quorumPercent, reached },
      ballots,
      audit: poll.auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        detail: log.detail,
        ballotHash: log.ballotHash,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt.toISOString(),
      })),
      protocolText: this.protocolText(poll.title, poll.voterScope, quorumPercent, votedWeight, totalWeight, ballots.length, reached),
    };
  }

  /**
   * Пакет для обычного пайщика: обезличенные итоги + только его собственные бюллетени.
   * Никаких чужих ФИО, СНИЛС, подписей, IP и User-Agent в ответ не попадает.
   */
  async memberEvidencePackage(
    pollId: string,
    targetUserId: string,
    requestedBy: string = targetUserId,
  ): Promise<MemberEvidencePackage> {
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw new NotFoundException('Пайщик не найден');
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: {
        questions: { orderBy: { order: 'asc' }, include: { options: true } },
        votes: {
          orderBy: { votedAt: 'asc' },
          include: {
            signature: true,
            question: { select: { text: true } },
            option: { select: { text: true } },
            spot: { select: { number: true } },
            owner: { select: { id: true } },
            voter: { select: { id: true } },
          },
        },
      },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');

    const { totalWeight, votedWeight, quorumPercent, reached } = await this.quorumFor(
      poll.voterScope,
      poll.votes,
      Number(poll.quorumPercent),
    );

    const questions = poll.questions.map((question) => ({
      id: question.id,
      text: question.text,
      options: question.options.map((option) => {
        const votes = poll.votes.filter(
          (vote) => vote.questionId === question.id && vote.optionId === option.id,
        );
        return {
          id: option.id,
          text: option.text,
          voteCount: votes.length,
          weight: votes.reduce((sum, vote) => sum + vote.weightSnapshot.toNumber(), 0),
        };
      }),
    }));

    const myVotes = poll.votes.filter(
      (vote) => vote.voterId === targetUserId || vote.ownerId === targetUserId,
    );
    const myBallots = myVotes
      .filter((vote) => vote.signature)
      .map((vote) => {
        const signature = vote.signature!;
        return {
          voteId: vote.id,
          votedAt: vote.votedAt.toISOString(),
          questionText: vote.question.text,
          optionText: vote.option.text,
          spotNumber: vote.spot.number,
          weight: vote.weightSnapshot.toNumber(),
          ballotHash: signature.ballotHash,
          ballotCanonical: signature.ballotCanonical,
          signature: signature.signature,
          certificate: signature.certificate,
          signerName: signature.signerName,
          isVerified: signature.isVerified,
          verificationMode: signature.verificationMode,
          verifiedAt: signature.verifiedAt.toISOString(),
        };
      });

    await this.audit(pollId, requestedBy, VoteAuditAction.EVIDENCE_EXPORTED, {
      detail:
        requestedBy === targetUserId
          ? `Обезличенный пакет для пайщика: ${myBallots.length} собственных бюллетеней`
          : `Пакет подготовлен для пайщика ${target.fullName}: ${myBallots.length} бюллетеней`,
    });

    const hasMock = myBallots.some((ballot) => ballot.verificationMode === 'MOCK');
    return {
      generatedAt: new Date().toISOString(),
      disclaimer: hasMock
        ? 'ДЕМО: подпись проверена мок-верификатором и не имеет юридической силы.'
        : 'Итоги голосования и бюллетень пайщика. Полный пакет доступен правлению и администратору.',
      poll: {
        id: poll.id,
        title: poll.title,
        voterScope: poll.voterScope,
        status: poll.status,
        startsAt: poll.startsAt.toISOString(),
        endsAt: poll.endsAt.toISOString(),
      },
      questions,
      quorum: { totalWeight, votedWeight, quorumPercent, reached },
      myBallots,
      protocolText: this.protocolText(
        poll.title,
        poll.voterScope,
        quorumPercent,
        votedWeight,
        totalWeight,
        poll.votes.length,
        reached,
      ),
    };
  }

  /** Единый расчёт кворума для итогов и пакетов доказательств. */
  private async quorumFor(
    voterScope: 'ALL_OWNERS' | 'MEMBERS_ONLY',
    votes: Array<{ spotId: string; weightSnapshot: Prisma.Decimal }>,
    quorumPercent: number,
  ): Promise<QuorumResult> {
    const [spots, settings] = await Promise.all([
      this.prisma.parkingSpot.findMany({
        include: {
          owner: { select: { isMember: true, isOwnerNonMember: true, isStaff: true } },
        },
      }),
      this.prisma.systemSettings.findUnique({ where: { id: 1 } }),
    ]);
    return calculateQuorum({
      spots: spots.map((spot) => ({
        id: spot.id,
        areaSqm: spot.areaSqm.toNumber(),
        owner: spot.owner,
      })),
      votes: votes.map((vote) => ({
        spotId: vote.spotId,
        weight: vote.weightSnapshot.toNumber(),
      })),
      voterScope,
      voteWeightMode: (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA',
      quorumPercent,
    });
  }

  private protocolText(
    title: string,
    scope: string,
    quorumPercent: number,
    votedWeight: number,
    totalWeight: number,
    ballots: number,
    reached: boolean,
  ): string {
    return (
      `Протокол общему собранию: ${title}. ` +
      `Форма голосования: заочная с применением электронных технических средств. ` +
      `Круг голосующих: ${scope === 'MEMBERS_ONLY' ? 'только члены ГСК' : 'все собственники'}. ` +
      `Общий вес голосов: ${totalWeight.toFixed(2)}; приняло участие: ${votedWeight.toFixed(2)} ` +
      `(${(totalWeight ? (votedWeight / totalWeight) * 100 : 0).toFixed(2)}%), ` +
      `порог кворума: ${quorumPercent}%. Кворум ${reached ? 'достигнут' : 'не достигнут'}. ` +
      `Зафиксировано бюллетеней с подписью: ${ballots}. ` +
      `Способ хранения и учёта результатов определяется решением общего собрания (ч. 7 ст. 19 ФЗ № 338-ФЗ).`
    );
  }

  private async validateBallot(
    userId: string,
    flags: PersonFlags,
    pollId: string,
    query: BallotQueryDto,
  ): Promise<ValidatedBallot> {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { questions: { include: { options: true } } },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (poll.status !== 'ACTIVE') throw new BadRequestException('Голосование не активно');
    const now = Date.now();
    if (poll.startsAt.getTime() > now) throw new BadRequestException('Голосование ещё не началось');
    if (poll.endsAt.getTime() < now) throw new BadRequestException('Голосование уже завершено');
    const question = poll.questions.find((item) => item.id === query.questionId);
    if (!question) throw new NotFoundException('Вопрос не найден в этом голосовании');
    const option = question.options.find((item) => item.id === query.optionId);
    if (!option) throw new NotFoundException('Вариант ответа не найден');

    const spot = await this.prisma.parkingSpot.findUnique({
      where: { id: query.spotId },
      include: {
        owner: {
          select: { isMember: true, isOwnerNonMember: true, isStaff: true },
        },
      },
    });
    if (!spot) throw new NotFoundException('Машино-место не найдено');
    // 338-ФЗ: аудитория определяется признаками владельца места, а не ролью представителя.
    if (!isSpotEligible(spot.owner, poll.voterScope)) {
      throw new ForbiddenException('Это место не допущено к данному собранию');
    }

    let proxyId: string | null = null;
    if (query.proxyId) {
      const proxy = await this.prisma.proxyDocument.findUnique({ where: { id: query.proxyId } });
      if (!proxy || proxy.agentId !== userId || proxy.principalId !== spot.ownerId) {
        throw new ForbiddenException('Доверенность не привязана к этому месту');
      }
      if (!proxy.isApproved || proxy.validUntil.getTime() < now) {
        throw new ForbiddenException('Доверенность не подтверждена или срок её действия истёк');
      }
      proxyId = proxy.id;
    } else {
      if (spot.ownerId !== userId) {
        throw new ForbiddenException('Можно голосовать только своим машино-местом или по доверенности');
      }
      if (!isOwner(flags)) {
        throw new ForbiddenException('В голосовании участвуют только члены ГСК и собственники');
      }
    }

    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const weight = calcVoteWeight(
      (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA',
      spot.areaSqm.toNumber(),
      1,
    );
    const ballot: Omit<ValidatedBallot, 'canonical' | 'hash'> = {
      pollId,
      questionId: question.id,
      optionId: option.id,
      spotId: spot.id,
      ownerId: spot.ownerId,
      voterId: userId,
      proxyId,
      weight,
    };
    const canonical = buildBallotCanonical(ballot);
    return {
      ...ballot,
      canonical,
      hash: createHash('sha256').update(canonical).digest('hex'),
    };
  }

  private async audit(
    pollId: string,
    userId: string | null,
    action: VoteAuditAction,
    extra: {
      detail?: string;
      ballotHash?: string;
      ipAddress?: string;
      userAgent?: string;
    } = {},
  ): Promise<void> {
    await this.prisma.voteAuditLog.create({
      data: {
        pollId,
        userId,
        action,
        detail: extra.detail ?? null,
        ballotHash: extra.ballotHash ?? null,
        ipAddress: extra.ipAddress ?? null,
        userAgent: extra.userAgent ?? null,
      },
    });
  }
}
