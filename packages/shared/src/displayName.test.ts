import { describe, expect, it } from 'vitest';
import { greetingName } from './displayName';

describe('greetingName', () => {
  it('Имя + Отчество, если оба полные', () => {
    expect(greetingName('Иванов Иван Иванович')).toBe('Иван Иванович');
    expect(greetingName('Орлова Мария Дмитриевна')).toBe('Мария Дмитриевна');
  });

  it('игнорирует пояснение роли в скобках', () => {
    expect(greetingName('Иванов Иван Иванович (администратор)')).toBe('Иван Иванович');
    expect(
      greetingName('Соколов Сергей Сергеевич (председатель правления, сторонний)'),
    ).toBe('Сергей Сергеевич');
  });

  it('только полное имя, если отчества нет', () => {
    expect(greetingName('Смирнов Алексей')).toBe('Алексей');
  });

  it('сокращённое имя + фамилия, если имя не полное', () => {
    expect(greetingName('Иванов И. Иванович')).toBe('И. Иванов');
    expect(greetingName('Петров П.')).toBe('П. Петров');
  });

  it('фамилия как последний вариант', () => {
    expect(greetingName('Иванов')).toBe('Иванов');
    expect(greetingName('')).toBe('');
    expect(greetingName(null)).toBe('');
  });
});
