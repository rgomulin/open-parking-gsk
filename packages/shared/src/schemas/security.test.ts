import { describe, expect, it } from 'vitest';
import { MAINTENANCE_EDITOR_ROLES, MAINTENANCE_LOG_VIEWER_ROLES, UserRole } from '../roles';
import {
  approveViolationSchema,
  createMaintenanceLogSchema,
  createMaintenanceTaskSchema,
  createViolationSchema,
  maintenanceLogQuerySchema,
  resolveViolationSchema,
} from './security';

const spotId = '11111111-1111-4111-8111-111111111111';
const itemId = '22222222-2222-4222-8222-222222222222';

describe('createMaintenanceTaskSchema', () => {
  it('принимает чек-лист с пунктами', () => {
    const task = createMaintenanceTaskSchema.parse({
      title: 'Проверка ворот',
      category: 'GATES',
      schedule: 'DAILY',
      items: [{ label: 'Шлагбаум открывается' }, { label: 'Пульт работает' }],
    });
    expect(task.items).toHaveLength(2);
    expect(task.isActive).toBe(true);
  });

  it('отклоняет неизвестную категорию', () => {
    expect(
      createMaintenanceTaskSchema.safeParse({
        title: 'Проверка',
        category: 'UNKNOWN',
        schedule: 'DAILY',
      }).success,
    ).toBe(false);
  });
});

describe('createMaintenanceLogSchema', () => {
  it('по умолчанию создаёт заявку при обнаружении проблемы', () => {
    const log = createMaintenanceLogSchema.parse({
      taskId: spotId,
      status: 'ISSUE_FOUND',
      checkResults: [{ itemId, status: 'ISSUE_FOUND' }],
    });
    expect(log.createTicket).toBe(true);
    expect(log.photoKeys).toEqual([]);
  });

  it('не даёт приложить больше трёх фото', () => {
    expect(
      createMaintenanceLogSchema.safeParse({
        taskId: spotId,
        status: 'OK',
        photoKeys: ['a', 'b', 'c', 'd'],
      }).success,
    ).toBe(false);
  });
});

describe('maintenanceLogQuerySchema', () => {
  it('принимает фильтр по статусу и чек-листу', () => {
    const query = maintenanceLogQuerySchema.parse({ taskId: spotId, status: 'ISSUE_FOUND' });
    expect(query.status).toBe('ISSUE_FOUND');
    expect(query.taskId).toBe(spotId);
  });

  it('отклоняет неизвестный статус обхода', () => {
    expect(maintenanceLogQuerySchema.safeParse({ status: 'UNKNOWN' }).success).toBe(false);
  });
});

describe('права на журнал обходов', () => {
  it('журнал читают админ, председатель и правление, но не охрана и бухгалтер', () => {
    expect(MAINTENANCE_LOG_VIEWER_ROLES).toEqual(
      expect.arrayContaining([UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER]),
    );
    expect(MAINTENANCE_LOG_VIEWER_ROLES).not.toContain(UserRole.SECURITY);
    expect(MAINTENANCE_LOG_VIEWER_ROLES).not.toContain(UserRole.ACCOUNTANT);
  });

  it('редактирование чек-листов остаётся за админом и председателем', () => {
    expect(MAINTENANCE_EDITOR_ROLES).toEqual([UserRole.ADMIN, UserRole.CHAIRMAN]);
  });
});

describe('createViolationSchema', () => {
  const base = {
    category: 'STORAGE',
    description: 'В проезде сложены покрышки',
    photoKeys: ['violation/photo.jpg'],
  } as const;

  it('принимает нарушение, привязанное к месту', () => {
    expect(createViolationSchema.safeParse({ ...base, spotId }).success).toBe(true);
  });

  it('принимает нарушение, привязанное к госномеру', () => {
    expect(createViolationSchema.safeParse({ ...base, plateNumber: 'а123вс 777' }).success).toBe(true);
  });

  it('требует место или госномер и запрещает указывать оба', () => {
    expect(createViolationSchema.safeParse(base).success).toBe(false);
    expect(createViolationSchema.safeParse({ ...base, spotId, plateNumber: 'А123ВС777' }).success).toBe(
      false,
    );
  });

  it('требует хотя бы одно фото', () => {
    expect(createViolationSchema.safeParse({ ...base, photoKeys: [], spotId }).success).toBe(false);
  });
});

describe('approveViolationSchema', () => {
  it('требует срок в будущем и комментарий', () => {
    expect(
      approveViolationSchema.safeParse({
        deadlineAt: new Date(Date.now() - 60_000).toISOString(),
        comment: 'Убрать покрышки',
      }).success,
    ).toBe(false);
    expect(
      approveViolationSchema.safeParse({
        deadlineAt: new Date(Date.now() + 86_400_000).toISOString(),
        comment: 'Убрать покрышки',
      }).success,
    ).toBe(true);
    expect(
      approveViolationSchema.safeParse({
        deadlineAt: new Date(Date.now() + 86_400_000).toISOString(),
        comment: '',
      }).success,
    ).toBe(false);
  });
});

describe('resolveViolationSchema', () => {
  it('требует фотоотчёт', () => {
    expect(resolveViolationSchema.safeParse({ photoKeys: [] }).success).toBe(false);
    expect(resolveViolationSchema.safeParse({ photoKeys: ['report/photo.jpg'] }).success).toBe(true);
  });
});
