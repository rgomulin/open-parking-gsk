import { describe, expect, it } from 'vitest';
import { normalizePlateNumber } from './plate';

describe('normalizePlateNumber', () => {
  it('приводит кириллический номер к каноническому виду', () => {
    expect(normalizePlateNumber('а123вс 777')).toBe('А123ВС777');
    expect(normalizePlateNumber('А 123 ВС - 777')).toBe('А123ВС777');
    expect(normalizePlateNumber('а123вс777')).toBe('А123ВС777');
  });

  it('заменяет латинские символы-двойники на кириллические', () => {
    expect(normalizePlateNumber('a123bc777')).toBe('А123ВС777');
    expect(normalizePlateNumber('E123MK 77')).toBe('Е123МК77');
    expect(normalizePlateNumber('o123pt777')).toBe('О123РТ777');
    expect(normalizePlateNumber('x123yh777')).toBe('Х123УН777');
  });

  it('поддерживает смешанный ввод и неразрывные пробелы', () => {
    expect(normalizePlateNumber('А123\u00a0вс-777')).toBe('А123ВС777');
    expect(normalizePlateNumber('a 123 ВС 777')).toBe('А123ВС777');
  });

  it('оставляет без кириллического аналога символы иностранных номеров в верхнем регистре', () => {
    // C — символ-двойник и по правилам ГСК заменяется на кириллическое «С».
    expect(normalizePlateNumber('ab 123 gd')).toBe('АВ123GD');
    expect(normalizePlateNumber('w1 iq 234')).toBe('W1IQ234');
  });

  it('устойчив к пустому вводу', () => {
    expect(normalizePlateNumber('   ')).toBe('');
    expect(normalizePlateNumber('')).toBe('');
  });
});
