import { describe, expect, it } from 'vitest';
import {
  calculateQuorum,
  isSpotEligible,
  optionPercent,
  optionResultWeight,
  spotVoteWeight,
  totalVoteWeight,
} from './quorum';
import { VoteWeightMode, VoterScope } from './roles';

const member = { isMember: true, isOwnerNonMember: false, isStaff: false };
const owner = { isMember: false, isOwnerNonMember: true, isStaff: false };
const staff = { isMember: false, isOwnerNonMember: false, isStaff: true };
const staffMember = { isMember: true, isOwnerNonMember: false, isStaff: true };

const spots = [
  { id: 's1', areaSqm: 14.5, owner: member },
  { id: 's2', areaSqm: 20, owner: owner },
  { id: 's3', areaSqm: 12.25, owner: staffMember },
  { id: 's4', areaSqm: 30, owner: staff },
];

describe('кворум по 338-ФЗ', () => {
  it('допускает только членов в MEMBERS_ONLY и всех собственников в ALL_OWNERS', () => {
    expect(isSpotEligible(member, VoterScope.MEMBERS_ONLY)).toBe(true);
    expect(isSpotEligible(owner, VoterScope.MEMBERS_ONLY)).toBe(false);
    expect(isSpotEligible(staff, VoterScope.ALL_OWNERS)).toBe(false);
    // isStaff сам по себе прав не даёт, но сотрудник-член голосует как член.
    expect(isSpotEligible(staffMember, VoterScope.MEMBERS_ONLY)).toBe(true);
  });

  it('BY_AREA: фонд голосов — сумма площадей допущенных мест', () => {
    expect(totalVoteWeight(spots, VoterScope.ALL_OWNERS, VoteWeightMode.BY_AREA)).toBe(46.75);
    expect(totalVoteWeight(spots, VoterScope.MEMBERS_ONLY, VoteWeightMode.BY_AREA)).toBe(26.75);
  });

  it('BY_SPOT: фонд голосов — количество допущенных мест', () => {
    expect(totalVoteWeight(spots, VoterScope.ALL_OWNERS, VoteWeightMode.BY_SPOT)).toBe(3);
    expect(totalVoteWeight(spots, VoterScope.MEMBERS_ONLY, VoteWeightMode.BY_SPOT)).toBe(2);
  });

  it('вес одного места зависит от режима и площади', () => {
    expect(spotVoteWeight(VoteWeightMode.BY_AREA, 14.5)).toBe(14.5);
    expect(spotVoteWeight(VoteWeightMode.BY_SPOT, 14.5)).toBe(1);
  });

  it('кворум достигается на границе порога 50.01%', () => {
    const result = calculateQuorum({
      spots: [
        { id: 's1', areaSqm: 50, owner: member },
        { id: 's2', areaSqm: 50, owner: member },
        { id: 's3', areaSqm: 50, owner: member },
        { id: 's4', areaSqm: 50, owner: member },
      ],
      votes: [{ spotId: 's1', weight: 50 }, { spotId: 's2', weight: 50 }],
      voterScope: VoterScope.ALL_OWNERS,
      voteWeightMode: VoteWeightMode.BY_AREA,
      quorumPercent: 50.01,
    });
    expect(result.totalWeight).toBe(200);
    expect(result.votedWeight).toBe(100);
    expect(result.participationPercent).toBe(50);
    expect(result.reached).toBe(false);
  });

  it('вес считается по weightSnapshot и одно место учитывается один раз', () => {
    const result = calculateQuorum({
      spots,
      votes: [
        { spotId: 's1', weight: 14.5 },
        { spotId: 's1', weight: 14.5 }, // второй вопрос того же места
        { spotId: 's2', weight: 20 },
        { spotId: 's4', weight: 30 }, // место сотрудника не допускается
      ],
      voterScope: VoterScope.ALL_OWNERS,
      voteWeightMode: VoteWeightMode.BY_AREA,
      quorumPercent: 50.01,
    });
    expect(result.votedWeight).toBe(34.5);
    expect(result.participationPercent).toBe(73.8);
    expect(result.reached).toBe(true);
    expect(result.unit).toBe('m2');
  });

  it('распределение голосов по вариантам и проценты', () => {
    const votes = [
      { optionId: 'yes', weight: 14.5 },
      { optionId: 'yes', weight: 20 },
      { optionId: 'no', weight: 12.25 },
    ];
    expect(optionResultWeight(votes, 'yes')).toEqual({ voteCount: 2, weight: 34.5 });
    expect(optionResultWeight(votes, 'no')).toEqual({ voteCount: 1, weight: 12.25 });
    expect(optionPercent(34.5, 46.75)).toBe(73.8);
    expect(optionPercent(0, 0)).toBe(0);
  });

  it('пустой фонд голосов не даёт кворум', () => {
    const result = calculateQuorum({
      spots: [],
      votes: [],
      voterScope: VoterScope.MEMBERS_ONLY,
      voteWeightMode: VoteWeightMode.BY_SPOT,
      quorumPercent: 50.01,
    });
    expect(result.totalWeight).toBe(0);
    expect(result.participationPercent).toBe(0);
    expect(result.reached).toBe(false);
    expect(result.unit).toBe('spot');
  });
});
