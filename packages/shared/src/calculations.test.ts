import { describe, expect, it } from 'vitest';
import {
  buildInvoicePurpose,
  buildPaymentQR,
  calcElectricityKopecks,
  calcVoteWeight,
  calcFeeKopecks,
  invoiceDueDate,
  isQuorumReached,
  kopecksToRubles,
  rublesToKopecks,
} from './calculations';
import {
  FeeCalcMode,
  VoteWeightMode,
  canAssignRole,
  isGskMember,
  isOwner,
  UserRole,
} from './roles';

describe('calcFeeKopecks', () => {
  const area = 14.5;

  it('PER_SQM умножает ставку на площадь и округляет до копеек', () => {
    expect(
      calcFeeKopecks(
        { feeCalcMode: FeeCalcMode.PER_SQM, baseTariffKopecks: 15000, fixedPartKopecks: 0 },
        area,
      ),
    ).toBe(217500);
  });

  it('FIXED_PER_SPOT игнорирует площадь', () => {
    expect(
      calcFeeKopecks(
        { feeCalcMode: FeeCalcMode.FIXED_PER_SPOT, baseTariffKopecks: 120000, fixedPartKopecks: 5000 },
        area,
      ),
    ).toBe(120000);
  });

  it('HYBRID добавляет фиксированную часть к ставке за м²', () => {
    expect(
      calcFeeKopecks(
        { feeCalcMode: FeeCalcMode.HYBRID, baseTariffKopecks: 10000, fixedPartKopecks: 50000 },
        area,
      ),
    ).toBe(195000);
  });

  it('добавляет электроэнергию и целевой взнос, сохраняя целые копейки', () => {
    expect(
      calcFeeKopecks(
        { feeCalcMode: FeeCalcMode.PER_SQM, baseTariffKopecks: 1, fixedPartKopecks: 0 },
        0.5,
        380,
        120,
      ),
    ).toBe(501);
  });
});

describe('calcElectricityKopecks', () => {
  it('считает однотарифный расход по разнице показаний', () => {
    const result = calcElectricityKopecks({
      valueT1: 125.5,
      previousT1: 100,
      isTwoTariff: false,
      tariffT1Kopecks: 380,
      tariffT2Kopecks: 210,
    });
    expect(result.consumptionT1).toBe(25.5);
    expect(result.totalKopecks).toBe(9690);
    expect(result.hasReadings).toBe(true);
  });

  it('учитывает оба тарифа и не разрешает отрицательный расход', () => {
    const result = calcElectricityKopecks({
      valueT1: 100,
      valueT2: 20,
      previousT1: 110,
      previousT2: 15,
      isTwoTariff: true,
      tariffT1Kopecks: 380,
      tariffT2Kopecks: 210,
    });
    expect(result.consumptionT1).toBe(0);
    expect(result.consumptionT2).toBe(5);
    expect(result.totalKopecks).toBe(1050);
  });

  it('помечает отсутствие показаний', () => {
    const result = calcElectricityKopecks({
      valueT1: 100,
      isTwoTariff: false,
      tariffT1Kopecks: 380,
      tariffT2Kopecks: 210,
    });
    expect(result.hasReadings).toBe(false);
    expect(result.totalKopecks).toBe(0);
  });
});

describe('buildInvoicePurpose', () => {
  it('для члена ГСК использует членский взнос', () => {
    expect(
      buildInvoicePurpose({
        isMember: true,
        period: '2026-11',
        spotNumber: 'A-101',
        ownerName: 'Иванов Иван Иванович',
      }),
    ).toBe('Членский взнос и оплата э/э за 2026-11, место №A-101, Иванов Иван Иванович');
  });

  it('для собственника без членства — плату за содержание общего имущества', () => {
    expect(
      buildInvoicePurpose({
        isMember: false,
        period: '2026-11',
        spotNumber: 'C-301',
        ownerName: 'Петров Пётр',
      }),
    ).toBe(
      'Плата за содержание общего имущества и оплата э/э за 2026-11, место №C-301, Петров Пётр',
    );
  });
});

describe('buildPaymentQR', () => {
  const bank = {
    name: 'ГСК «Паркинг»',
    inn: '7707083893',
    kpp: '770701001',
    bankName: 'ПАО Сбербанк',
    bik: '044525225',
    corrAccount: '30101810400000000225',
    account: '40703810600000000001',
  };

  it('формирует строку ГОСТ Р 56042-2014 с PayeeINN и суммой в копейках', () => {
    const qr = buildPaymentQR(bank, {
      fullName: 'Иванов Иван',
      purpose: 'Членский взнос за 2026-11',
      amountKopecks: 217500,
    });
    expect(qr.startsWith('ST00012|')).toBe(true);
    expect(qr).toContain('PayeeINN=7707083893');
    expect(qr).toContain('Sum=217500');
    expect(qr).toContain('PersonalAcc=40703810600000000001');
    expect(qr).not.toContain('|INN=');
  });

  it('экранирует разделители внутри значений', () => {
    const qr = buildPaymentQR(bank, {
      purpose: 'Взнос|за 11.2026',
      amountKopecks: 100,
    });
    expect(qr).toContain('Purpose=Взнос за 11.2026');
    expect(qr.split('|').length).toBe(10);
  });
});

describe('invoiceDueDate', () => {
  it('указывает 10-е число месяца, следующего за периодом', () => {
    expect(invoiceDueDate('2026-11')).toBe('2026-12-10');
    expect(invoiceDueDate('2026-01')).toBe('2026-02-10');
  });

  it('сдвигает дату на последний день короткого месяца', () => {
    expect(invoiceDueDate('2026-01', 31)).toBe('2026-02-28');
  });

  it('возвращает пустую строку для некорректного периода', () => {
    expect(invoiceDueDate('непериод')).toBe('');
  });
});

describe('рубли и копейки', () => {
  it('преобразует ввод в рублях в целые копейки', () => {
    expect(rublesToKopecks('1500.50')).toBe(150050);
    expect(rublesToKopecks('1 500,5')).toBe(150050);
    expect(rublesToKopecks('0,01')).toBe(1);
    expect(rublesToKopecks('12.345')).toBeNull();
  });

  it('форматирует копейки для поля ввода', () => {
    expect(kopecksToRubles(150050)).toBe('1500.50');
  });
});

describe('голосование и 338-ФЗ', () => {
  it('кворум достигается на границе порога', () => {
    expect(isQuorumReached(50, 100, 50)).toBe(true);
    expect(isQuorumReached(49, 100, 50)).toBe(false);
    expect(isQuorumReached(1, 0, 50)).toBe(false);
  });

  it('338-ФЗ: правление — только для членов ГСК', () => {
    expect(canAssignRole(UserRole.BOARD_MEMBER, false)).toBe(false);
    expect(canAssignRole(UserRole.BOARD_MEMBER, true)).toBe(true);
    expect(canAssignRole(UserRole.CHAIRMAN, false)).toBe(true);
    expect(canAssignRole(UserRole.ACCOUNTANT, true)).toBe(true);
  });

  it('STAFF может быть членом ГСК, но сам по себе голосования не даёт', () => {
    const memberStaff = { isMember: true, isOwnerNonMember: false, isStaff: true };
    const ownerStaff = { isMember: false, isOwnerNonMember: true, isStaff: true };
    const staffOnly = { isMember: false, isOwnerNonMember: false, isStaff: true };

    expect(isGskMember(memberStaff)).toBe(true);
    expect(isOwner(memberStaff)).toBe(true);
    expect(isGskMember(ownerStaff)).toBe(false);
    expect(isOwner(ownerStaff)).toBe(true);
    expect(isGskMember(staffOnly)).toBe(false);
    expect(isOwner(staffOnly)).toBe(false);
  });

  it('вес голоса считается по площади или по числу мест', () => {
    expect(calcVoteWeight(VoteWeightMode.BY_AREA, 14.5, 2)).toBe(14.5);
    expect(calcVoteWeight(VoteWeightMode.BY_SPOT, 14.5, 2)).toBe(2);
  });
});
