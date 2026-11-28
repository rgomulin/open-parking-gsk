import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseRegistryRows } from './registry';
import { UserRole } from './roles';

test('valid row is normalized: phone, flags, role alias and decimal area', () => {
  const result = parseRegistryRows([
    {
      ФИО: 'Иванов Иван Иванович',
      Телефон: '+7 (916) 000-00-01',
      Email: 'USER@EXAMPLE.RU',
      Роль: 'Пайщик',
      'Член ГСК': 'да',
      'Собственник-нечлен': 'нет',
      Сотрудник: '0',
      'Номер места': 'A-101',
      Уровень: '-1',
      'Площадь, м²': '14,50',
    },
  ]);
  assert.equal(result.totalRows, 1);
  assert.equal(result.invalidRows, 0);
  const row = result.rows[0];
  assert.equal(row.fullName, 'Иванов Иван Иванович');
  assert.equal(row.phone, '+79160000001');
  assert.equal(row.email, 'user@example.ru');
  assert.equal(row.role, UserRole.USER);
  assert.equal(row.isMember, true);
  assert.equal(row.areaSqm, '14.50');
  assert.equal(row.rowNumber, 2);
});

test('invalid rows collect human-readable errors', () => {
  const result = parseRegistryRows([
    {
      ФИО: 'Петров Пётр',
      Телефон: 'не номер',
      Роль: 'Правление',
      'Член ГСК': 'нет',
      'Собственник-нечлен': 'да',
      Сотрудник: 'maybe',
      'Площадь, м²': 'abc',
    },
  ]);
  assert.equal(result.invalidRows, 1);
  assert.equal(result.validRows, 0);
  const errors = result.rows[0].errors.join(' ');
  assert.match(errors, /Телефон/);
  assert.match(errors, /Сотрудник/);
  assert.match(errors, /члена ГСК|правления|членом правления/i);
});

test('empty rows are skipped and preview is capped at 100', () => {
  const empty = Object.fromEntries(['ФИО', 'Телефон', 'Роль'].map((key) => [key, '']));
  const valid = {
    ФИО: 'Пайщик',
    Телефон: '+79160000099',
    Роль: 'USER',
    'Член ГСК': 'да',
  };
  const result = parseRegistryRows([empty, ...Array.from({ length: 150 }, () => ({ ...valid }))]);
  assert.equal(result.totalRows, 150);
  assert.equal(result.rows.length, 100);
});
