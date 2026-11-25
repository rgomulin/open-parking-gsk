import { FeeCalcMode, VoteWeightMode } from './roles';

export interface FeeSettings {
  feeCalcMode: FeeCalcMode;
  baseTariffKopecks: number;
  fixedPartKopecks: number;
}

/**
 * Расчёт взноса в копейках. Деньги нигде не хранятся в Float:
 * результат округляется до целого числа копеек.
 */
export function calcFeeKopecks(
  settings: FeeSettings,
  areaSqm: number,
  electricityKopecks = 0,
  targetKopecks = 0,
): number {
  const area = Math.max(0, areaSqm);
  let base = 0;
  switch (settings.feeCalcMode) {
    case FeeCalcMode.PER_SQM:
      base = Math.round(settings.baseTariffKopecks * area);
      break;
    case FeeCalcMode.FIXED_PER_SPOT:
      base = settings.baseTariffKopecks;
      break;
    case FeeCalcMode.HYBRID:
      base = settings.fixedPartKopecks + Math.round(settings.baseTariffKopecks * area);
      break;
  }
  return base + electricityKopecks + targetKopecks;
}

/** Вес голоса: по площади (BY_AREA) или по количеству мест (BY_SPOT). */
export function calcVoteWeight(mode: VoteWeightMode, areaSqm: number, spotCount = 1): number {
  return mode === VoteWeightMode.BY_AREA ? Math.max(0, areaSqm) : Math.max(0, spotCount);
}

/** Кворум считается достигнутым, когда доля проголосовавших >= порога. */
export function isQuorumReached(
  votedWeight: number,
  totalWeight: number,
  quorumPercent: number,
): boolean {
  if (totalWeight <= 0) return false;
  return (votedWeight / totalWeight) * 100 >= quorumPercent;
}

/** Назначение платежа по 338-ФЗ зависит от членства в ГСК. */
export function invoicePurpose(isMember: boolean): string {
  return isMember ? 'Членский взнос' : 'Плата за содержание общего имущества';
}

export interface BallotData {
  pollId: string;
  questionId: string;
  optionId: string;
  spotId: string;
  ownerId: string;
  voterId: string;
  weight: number;
}

/**
 * Каноническое представление бюллетеня. Подписывается именно эта строка:
 * любые изменения вопроса, варианта, веса или участника меняют хеш.
 */
export function buildBallotCanonical(ballot: BallotData): string {
  return [
    'GSK-BALLOT-v1',
    ballot.pollId,
    ballot.questionId,
    ballot.optionId,
    ballot.spotId,
    ballot.ownerId,
    ballot.voterId,
    Number(ballot.weight).toFixed(2),
  ].join('|');
}

/** Строка для QR-кода платежа по ГОСТ Р 56042-2014. */
export function buildPaymentQR(
  bank: {
    name: string;
    inn: string;
    kpp?: string | null;
    bankName: string;
    bik: string;
    corrAccount: string;
    account: string;
  },
  payer: { fullName: string; purpose: string; amountKopecks: number },
): string {
  const fields: Array<[string, string | number]> = [
    ['Name', bank.name],
    ['PersonalAcc', bank.account],
    ['BankName', bank.bankName],
    ['BIC', bank.bik],
    ['CorrespAcc', bank.corrAccount],
    ['Purpose', payer.purpose],
    ['Sum', payer.amountKopecks],
  ];
  if (bank.inn) fields.push(['INN', bank.inn]);
  if (bank.kpp) fields.push(['KPP', bank.kpp]);
  return `ST00012|${fields.map(([key, value]) => `${key}=${value}`).join('|')}`;
}
