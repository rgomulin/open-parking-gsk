import { isGskMember, isOwner } from './roles';
import type { PersonFlags, VoterScope, VoteWeightMode } from './roles';
import { calcVoteWeight, isQuorumReached } from './calculations';

/**
 * Расчёт кворума и веса голосов по 338-ФЗ (Спринт 4).
 * Ничего не зависит от Prisma/BD: эти же функции используются вебом и мобильным приложением.
 */

/** Место с признаками владельца и площадью (Decimal(10,2) приходит числом/строкой). */
export interface VotingSpot {
  id: string;
  areaSqm: number | string;
  owner: PersonFlags;
}

/** Вес, зафиксированный в Vote.weightSnapshot в момент голосования. */
export interface CastVoteWeight {
  spotId: string;
  weight: number;
}

export interface QuorumResult {
  /** Общий фонд голосов допущенных к собранию мест. */
  totalWeight: number;
  /** Вес мест, по которым подан хотя бы один голос. */
  votedWeight: number;
  /** Фактическая явка, % от общего фонда. */
  participationPercent: number;
  /** Порог, установленный в собрании (по умолчанию 50.01%). */
  quorumPercent: number;
  reached: boolean;
  /** Единица измерения: м² или места. */
  unit: 'm2' | 'spot';
}

/** Допуск места к собранию: MEMBERS_ONLY — только члены, ALL_OWNERS — члены и собственники. */
export function isSpotEligible(owner: PersonFlags, voterScope: VoterScope): boolean {
  return voterScope === 'MEMBERS_ONLY' ? isGskMember(owner) : isOwner(owner);
}

/** Округление до копеек/сотых м², чтобы избежать дробных хвостов Decimal. */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Вес одного места по настройке системы. */
export function spotVoteWeight(mode: VoteWeightMode, areaSqm: number | string): number {
  return round2(calcVoteWeight(mode, Number(areaSqm), 1));
}

/** Общий возможный вес голосов всех мест, попадающих под аудиторию собрания. */
export function totalVoteWeight(
  spots: VotingSpot[],
  voterScope: VoterScope,
  voteWeightMode: VoteWeightMode,
): number {
  const eligible = spots.filter((spot) => isSpotEligible(spot.owner, voterScope));
  return round2(
    eligible.reduce((sum, spot) => sum + spotVoteWeight(voteWeightMode, spot.areaSqm), 0),
  );
}

/**
 * Итог кворума. Взвешенные голоса берутся из weightSnapshot — история протокола
 * не должна меняться при последующей продаже места или смене площади.
 * Одно место считается один раз, даже если пайщик ответил на несколько вопросов.
 */
export function calculateQuorum(input: {
  spots: VotingSpot[];
  votes: CastVoteWeight[];
  voterScope: VoterScope;
  voteWeightMode: VoteWeightMode;
  quorumPercent: number;
}): QuorumResult {
  const eligibleIds = new Set(
    input.spots.filter((spot) => isSpotEligible(spot.owner, input.voterScope)).map((spot) => spot.id),
  );
  const weightBySpot = new Map<string, number>();
  for (const vote of input.votes) {
    if (!eligibleIds.has(vote.spotId) || weightBySpot.has(vote.spotId)) continue;
    weightBySpot.set(vote.spotId, round2(Number(vote.weight)));
  }
  const totalWeight = totalVoteWeight(input.spots, input.voterScope, input.voteWeightMode);
  const votedWeight = round2([...weightBySpot.values()].reduce((sum, weight) => sum + weight, 0));
  const participationPercent =
    totalWeight > 0 ? round2((votedWeight / totalWeight) * 100) : 0;

  return {
    totalWeight,
    votedWeight,
    participationPercent,
    quorumPercent: input.quorumPercent,
    reached: isQuorumReached(votedWeight, totalWeight, input.quorumPercent),
    unit: input.voteWeightMode === 'BY_AREA' ? 'm2' : 'spot',
  };
}

/** Распределение голосов по варианту ответа в абсолютном весе и процентах. */
export function optionResultWeight(
  votes: Array<{ optionId: string; weight: number }>,
  optionId: string,
): { weight: number; voteCount: number } {
  const matching = votes.filter((vote) => vote.optionId === optionId);
  return {
    voteCount: matching.length,
    weight: round2(matching.reduce((sum, vote) => sum + Number(vote.weight), 0)),
  };
}

/** Доля варианта от общего веса голосов (знаменатель — все поданные голоса). */
export function optionPercent(weight: number, totalVotedWeight: number): number {
  return totalVotedWeight > 0 ? round2((weight / totalVotedWeight) * 100) : 0;
}
