import { describe, expect, it } from 'vitest';
import { matchStatementPayments, parse1cBankStatement } from './bankStatement';
import type { StatementInvoice } from './bankStatement';

const statement = `1С:Предприятие 8.1
Клиент-Банк
ПланСчет=...

СекцияДокумент=Платежное поручение
Номер=15
Дата=25.11.2026
Сумма=2 175,00
Плательщик=Иванов Иван Иванович
Получатель=ГСК Паркинг
НазначениеПлатежа=Членский взнос за 11.2026, место №A-101, Иванов Иван Иванович
КонецДокумента

СекцияДокумент=Платежное поручение
Номер=16
Дата=26.11.2026
Сумма=1500.50
Плательщик=ООО Ромашка
Получатель=ГСК Паркинг
НазначениеПлатежа=Оплата по договору
КонецДокумента

СекцияРасчСчет=...
КонецРасчСчет`;

const invoices: StatementInvoice[] = [
  {
    id: 'inv-1',
    period: '2026-11',
    spotNumber: 'A-101',
    ownerName: 'Иванов Иван Иванович',
    totalKopecks: 217500,
    purposeText: 'Членский взнос и оплата э/э за 2026-11, место №A-101',
  },
  {
    id: 'inv-2',
    period: '2026-11',
    spotNumber: 'B-205',
    ownerName: 'Сидоров Сидор',
    totalKopecks: 217500,
    purposeText: 'Членский взнос и оплата э/э за 2026-11, место №B-205',
  },
];

describe('parse1cBankStatement', () => {
  it('разбирает секции и суммы с пробелами и запятой', () => {
    const payments = parse1cBankStatement(statement);
    expect(payments).toHaveLength(2);
    expect(payments[0]).toMatchObject({
      date: '2026-11-25',
      documentNumber: '15',
      amountKopecks: 217500,
      payerName: 'Иванов Иван Иванович',
    });
    expect(payments[1].amountKopecks).toBe(150050);
  });

  it('возвращает стабильный externalId для повторного импорта', () => {
    const first = parse1cBankStatement(statement)[0];
    const second = parse1cBankStatement(statement)[0];
    expect(first.externalId).toBe(second.externalId);
    expect(first.externalId).not.toBe(parse1cBankStatement(statement)[1].externalId);
  });

  it('не падает на пустом тексте', () => {
    expect(parse1cBankStatement('')).toEqual([]);
  });
});

describe('matchStatementPayments', () => {
  it('предпочитает совпадение по номеру места, затем по ФИО и сумме', () => {
    const matches = matchStatementPayments(parse1cBankStatement(statement), invoices);
    expect(matches[0].candidates[0].matchType).toBe('SPOT');
    expect(matches[0].candidates[0].invoice.id).toBe('inv-1');
    expect(matches[1].candidates).toEqual([]);
  });

  it('находит квитанцию по ФИО, если номера места нет', () => {
    const payment = parse1cBankStatement(statement)[1];
    const matches = matchStatementPayments(
      [{ ...payment, purpose: 'Взнос за место, Иванов', amountKopecks: 100 }],
      invoices,
    );
    expect(matches[0].candidates[0].matchType).toBe('NAME');
    expect(matches[0].candidates[0].invoice.id).toBe('inv-1');
  });
});
