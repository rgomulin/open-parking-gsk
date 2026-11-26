import { FeeCalcMode, PersonType, VoteWeightMode } from './roles';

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

/** Базовый текст назначения платежа по 338-ФЗ (без деталей периода и места). */
export function invoicePurpose(personType: PersonType): string {
  return personType === PersonType.MEMBER
    ? 'Членский взнос'
    : 'Плата за содержание общего имущества';
}

/**
 * Полное назначение платежа для квитанции. Для членов ГСК — членский взнос,
 * для собственников без членства — плата за содержание общего имущества (338-ФЗ).
 * Сотрудники не владеют местами, поэтому квитанций у них быть не должно.
 */
export function buildInvoicePurpose(input: {
  personType: PersonType;
  period: string;
  spotNumber: string;
  ownerName: string;
}): string {
  const prefix = invoicePurpose(input.personType);
  return `${prefix} и оплата э/э за ${input.period}, место №${input.spotNumber}, ${input.ownerName}`;
}

export interface ElectricityInput {
  /** Показания за текущий период (кВт·ч, Decimal(10,2) в БД). */
  valueT1: number;
  valueT2?: number | null;
  /** Показания предыдущего периода. */
  previousT1?: number | null;
  previousT2?: number | null;
  isTwoTariff: boolean;
  tariffT1Kopecks: number;
  tariffT2Kopecks: number;
}

export interface ElectricityResult {
  consumptionT1: number;
  consumptionT2: number;
  kopecksT1: number;
  kopecksT2: number;
  totalKopecks: number;
  /** Признак «Нет показаний» для интерфейса. */
  hasReadings: boolean;
}

/**
 * Электроэнергия = расход (текущие - предыдущие) × тариф. Отрицательный расход
 * (например, после замены счётчика) не начисляется. Результат — целые копейки.
 */
export function calcElectricityKopecks(input: ElectricityInput): ElectricityResult {
  const hasReadings =
    input.previousT1 != null &&
    (input.valueT1 > 0 || (input.isTwoTariff && (input.valueT2 ?? 0) > 0));
  const consumptionT1 = hasReadings ? Math.max(0, input.valueT1 - (input.previousT1 ?? 0)) : 0;
  const consumptionT2 =
    hasReadings && input.isTwoTariff
      ? Math.max(0, (input.valueT2 ?? 0) - (input.previousT2 ?? 0))
      : 0;
  const kopecksT1 = Math.round(consumptionT1 * input.tariffT1Kopecks);
  const kopecksT2 = Math.round(consumptionT2 * input.tariffT2Kopecks);
  return {
    consumptionT1,
    consumptionT2,
    kopecksT1,
    kopecksT2,
    totalKopecks: kopecksT1 + kopecksT2,
    hasReadings,
  };
}

/** Ввод суммы в рублях (например, «1500.50») → целые копейки. */
export function rublesToKopecks(value: string | number): number | null {
  const text = typeof value === 'number' ? value.toFixed(2) : value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [rubles, kopecks = ''] = text.split('.');
  return Number(rubles) * 100 + Number(kopecks.padEnd(2, '0'));
}

/** Целые копейки → строка для поля ввода в рублях (например, «1500.50»). */
export function kopecksToRubles(kopecks: number): string {
  return (Math.round(kopecks) / 100).toFixed(2);
}

/**
 * Срок оплаты квитанции: указанный день месяца, следующего за периодом начисления.
 * Если в следующем месяце меньше дней, дата сдвигается на его последний день.
 */
export function invoiceDueDate(period: string, dueDay = 10): string {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return '';
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(Math.max(1, dueDay), lastDay);
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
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

export interface PaymentBankRequisites {
  name: string;
  inn: string;
  kpp?: string | null;
  bankName: string;
  bik: string;
  corrAccount: string;
  account: string;
}

export interface PaymentPayer {
  /** ФИО плательщика оставлено в API для совместимости; в строку ГОСТ не входит. */
  fullName?: string;
  purpose: string;
  amountKopecks: number;
}

/** Разделитель полей и знак «=» недопустимы внутри значений строки ГОСТ. */
function escapeQrValue(value: string | number): string {
  return String(value).replace(/[|=]/g, ' ');
}

/**
 * Строка для QR-кода платежа по ГОСТ Р 56042-2014.
 * Sum указывается в копейках, ИНН получателя — в поле PayeeINN.
 */
export function buildPaymentQR(bank: PaymentBankRequisites, payer: PaymentPayer): string {
  const fields: Array<[string, string | number]> = [
    ['Name', bank.name],
    ['PersonalAcc', bank.account],
    ['BankName', bank.bankName],
    ['BIC', bank.bik],
    ['CorrespAcc', bank.corrAccount],
    ['PayeeINN', bank.inn],
    ['Purpose', payer.purpose],
    ['Sum', Math.round(payer.amountKopecks)],
  ];
  if (bank.kpp) fields.push(['KPP', bank.kpp]);
  return `ST00012|${fields.map(([key, value]) => `${key}=${escapeQrValue(value)}`).join('|')}`;
}
