/**
 * Реквизиты оператора персональных данных для публичных документов `/privacy` и `/consent`.
 *
 * ВАЖНО ДО ВЫВОДА В ЭКСПЛУАТАЦИЮ:
 * замените все значения с `PLACEHOLDER` на реальные сведения ГСК. Пока это не сделано,
 * на страницах документов отображается предупреждение (см. `operatorNeedsSetup`).
 * Не используйте демо-реквизиты из `seed.ts` — они вымышленные.
 */
export const legalOperator = {
  shortName: 'ГСК «Подземный паркинг»',
  fullName: 'Гаражный потребительский кооператив «Подземный паркинг»',
  inn: 'PLACEHOLDER',
  kpp: 'PLACEHOLDER',
  address: 'PLACEHOLDER — юридический адрес ГСК',
  email: 'PLACEHOLDER — почта для обращений по ПДн',
  phone: 'PLACEHOLDER — телефон для обращений по ПДн',
  responsiblePerson: 'PLACEHOLDER — ответственный за организацию обработки ПДн',
  /** Дата редакции обоих публичных документов. */
  revisionDate: '25.11.2026',
} as const;

export const operatorNeedsSetup = Object.values(legalOperator).some((value) =>
  value.includes('PLACEHOLDER'),
);
