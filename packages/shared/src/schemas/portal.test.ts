import { describe, expect, it } from 'vitest';
import { notifyBlockSchema } from './portal';

const base = { plateNumber: 'а123вс 777', reason: 'BLOCK_EXIT' } as const;

describe('notifyBlockSchema', () => {
  it('принимает предустановленную причину без текста', () => {
    const parsed = notifyBlockSchema.parse(base);
    expect(parsed.reason).toBe('BLOCK_EXIT');
    expect(parsed.replyRequested).toBe(false);
  });

  it('требует текст для свободного обращения и ограничивает его 500 знаками', () => {
    expect(notifyBlockSchema.safeParse({ ...base, reason: 'FREE_TEXT' }).success).toBe(false);
    expect(
      notifyBlockSchema.safeParse({ ...base, reason: 'FREE_TEXT', message: 'x'.repeat(501) }).success,
    ).toBe(false);
    const valid = notifyBlockSchema.parse({
      ...base,
      reason: 'FREE_TEXT',
      message: 'Машина стоит в проезде уже второй день.',
    });
    expect(valid.message).toContain('второй день');
  });

  it('требует имя и телефон при запросе обратной связи', () => {
    expect(notifyBlockSchema.safeParse({ ...base, replyRequested: true }).success).toBe(false);
    expect(
      notifyBlockSchema.safeParse({
        ...base,
        replyRequested: true,
        senderName: 'Иван',
        senderPhone: '89160000004',
      }).success,
    ).toBe(true);
  });

  it('нормализует телефон отправителя к формату +7…', () => {
    const parsed = notifyBlockSchema.parse({
      ...base,
      replyRequested: true,
      senderName: 'Иван',
      senderPhone: '8 (916) 000-00-04',
    });
    expect(parsed.senderPhone).toBe('+79160000004');
  });

  it('принимает текст и для предустановленной причины', () => {
    const parsed = notifyBlockSchema.parse({ ...base, message: 'Дополнительно: фары горят.' });
    expect(parsed.message).toBe('Дополнительно: фары горят.');
  });
});
