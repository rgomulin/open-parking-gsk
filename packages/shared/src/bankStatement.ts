import { rublesToKopecks } from './calculations';

/**
 * Платёж из выписки 1С «Клиент-Банк» (формат 1c_to_kl.txt).
 * externalId — детерминированный ключ, чтобы повторный импорт не создавал дубли.
 */
export interface BankPayment {
  externalId: string;
  date: string;
  documentNumber: string;
  amountKopecks: number;
  payerName: string;
  recipientName: string;
  purpose: string;
}

export interface StatementInvoice {
  id: string;
  period: string;
  spotNumber: string;
  ownerName: string;
  totalKopecks: number;
  purposeText: string;
}

export type MatchType = 'SPOT' | 'NAME' | 'AMOUNT';

export interface StatementCandidate {
  invoice: StatementInvoice;
  matchType: MatchType;
  reason: string;
  score: number;
}

export interface StatementMatch {
  payment: BankPayment;
  candidates: StatementCandidate[];
}

/** Парсер выписки 1С Клиент-Банк: WINDOWS-1251/UTF-8, секции «СекцияДокумент». */
export function parse1cBankStatement(text: string): BankPayment[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const payments: BankPayment[] = [];
  let current: Record<string, string> | null = null;

  const flush = (): void => {
    if (!current) return;
    const amountKopecks = rublesToKopecks(current['Сумма'] ?? '');
    if (amountKopecks != null && amountKopecks > 0) {
      const rawDate = current['Дата'] ?? '';
      const dateParts = rawDate.split('.');
      const date =
        dateParts.length === 3
          ? `${dateParts[2]}-${dateParts[1]}-${dateParts[0]}`
          : rawDate;
      const documentNumber = current['Номер'] ?? '';
      const purpose = current['НазначениеПлатежа'] ?? '';
      payments.push({
        externalId: `${date}|${documentNumber}|${amountKopecks}|${hash(purpose)}`,
        date,
        documentNumber,
        amountKopecks,
        payerName: current['Плательщик'] ?? '',
        recipientName: current['Получатель'] ?? '',
        purpose,
      });
    }
    current = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === 'КонецДокумента') {
      flush();
      continue;
    }
    if (line.startsWith('СекцияДокумент=')) {
      flush();
      current = {};
      continue;
    }
    if (!current || !line) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (key === 'КонецДокумента') {
      flush();
      continue;
    }
    current[key] = line.slice(separator + 1).trim();
  }
  flush();

  return payments.sort((a, b) => a.date.localeCompare(b.date));
}

/** Некриптографический хеш только для стабильного externalId импортированного платежа. */
function hash(value: string): string {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) | 0;
  }
  return (result >>> 0).toString(36);
}

/**
 * Сопоставление платежей с неоплаченными квитанциями: номер места в назначении,
 * ФИО владельца и точное совпадение суммы. Возвращает все платежи с кандидатами
 * для предпросмотра — итоговое решение принимает бухгалтер.
 */
export function matchStatementPayments(
  payments: BankPayment[],
  invoices: StatementInvoice[],
): StatementMatch[] {
  return payments.map((payment) => {
    const haystack = `${payment.purpose} ${payment.payerName}`.toLowerCase();
    const candidates: StatementCandidate[] = [];

    for (const invoice of invoices) {
      let score = 0;
      let type: MatchType = 'AMOUNT';
      let reason = 'Совпадение суммы';
      const spot = invoice.spotNumber.toLowerCase();
      if (spot && haystack.includes(spot)) {
        score += 100;
        type = 'SPOT';
        reason = `Номер места ${invoice.spotNumber} в назначении платежа`;
      } else {
        const surname = invoice.ownerName.trim().split(/\s+/)[0]?.toLowerCase();
        if (surname && surname.length >= 3 && haystack.includes(surname)) {
          score += 40;
          type = 'NAME';
          reason = `ФИО владельца ${invoice.ownerName} в платеже`;
        }
      }
      if (payment.amountKopecks === invoice.totalKopecks) {
        score += 30;
        if (type === 'AMOUNT') reason = 'Точное совпадение суммы';
      }
      if (score > 0) candidates.push({ invoice, matchType: type, reason, score });
    }

    candidates.sort((a, b) => b.score - a.score);
    return { payment, candidates };
  });
}
