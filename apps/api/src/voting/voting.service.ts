import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole, VoteAuditAction } from '@prisma/client';
import { buildBallotCanonical, calcVoteWeight, isGskMember, PersonType } from '@gsk/shared';
import type {
  BallotPreview,
  BallotQueryDto,
  CastVoteDto,
  EvidencePackage,
  MemberEvidencePackage,
} from '@gsk/shared';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { BallotSignatureVerifier } from './signatures/ballot-signature.verifier';

interface ValidatedBallot {
  pollId: string;
  questionId: string;
  optionId: string;
  spotId: string;
  ownerId: string;
  voterId: string;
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
    personType: PersonType,
    pollId: string,
    query: BallotQueryDto,
  ): Promise<BallotPreview> {
    const ballot = await this.validateBallot(userId, personType, pollId, query);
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
    personType: PersonType,
    pollId: string,
    dto: CastVoteDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ballot = await this.validateBallot(userId, personType, pollId, dto);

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

    const totalWeight = await this.eligibleTotalWeight(poll.voterScope);
    const votedWeight = poll.votes.reduce((sum, vote) => sum + vote.weightSnapshot.toNumber(), 0);
    const quorumPercent = Number(poll.quorumPercent);
    const reached = totalWeight > 0 ? (votedWeight / totalWeight) * 100 >= quorumPercent : false;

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

    const totalWeight = await this.eligibleTotalWeight(poll.voterScope);
    const votedWeight = poll.votes.reduce((sum, vote) => sum + vote.weightSnapshot.toNumber(), 0);
    const quorumPercent = Number(poll.quorumPercent);
    const reached = totalWeight > 0 ? (votedWeight / totalWeight) * 100 >= quorumPercent : false;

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

  private async eligibleTotalWeight(scope: string): Promise<number> {
    const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const mode = (settings?.voteWeightMode as 'BY_AREA' | 'BY_SPOT') ?? 'BY_AREA';
    const spots = await this.prisma.parkingSpot.findMany({
      where: scope === 'MEMBERS_ONLY' ? { owner: { personType: PersonType.MEMBER } } : {},
      select: { areaSqm: true },
    });
    return spots.reduce((sum, spot) => sum + calcVoteWeight(mode, spot.areaSqm.toNumber(), 1), 0);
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
    personType: PersonType,
    pollId: string,
    query: BallotQueryDto,
  ): Promise<ValidatedBallot> {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { questions: { include: { options: true } } },
    });
    if (!poll) throw new NotFoundException('Голосование не найдено');
    if (personType === PersonType.STAFF) {
      throw new ForbiddenException('Сотрудники ГСК не участвуют в голосованиях');
    }
    if (poll.status !== 'ACTIVE') throw new BadRequestException('Голосование не активно');
    const now = Date.now();
    if (poll.startsAt.getTime() > now) throw new BadRequestException('Голосование ещё не началось');
    if (poll.endsAt.getTime() < now) throw new BadRequestException('Голосование уже завершено');
    if (poll.voterScope === 'MEMBERS_ONLY' && !isGskMember(personType)) {
      throw new ForbiddenException('Голосование доступно только членам ГСК');
    }

    const question = poll.questions.find((item) => item.id === query.questionId);
    if (!question) throw new NotFoundException('Вопрос не найден в этом голосовании');
    const option = question.options.find((item) => item.id === query.optionId);
    if (!option) throw new NotFoundException('Вариант ответа не найден');

    const spot = await this.prisma.parkingSpot.findUnique({ where: { id: query.spotId } });
    if (!spot || spot.ownerId !== userId) {
      throw new ForbiddenException('Можно голосовать только своим машино-местом');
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
