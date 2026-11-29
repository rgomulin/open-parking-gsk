import { z } from 'zod';

// ==================== ЖУРНАЛ ОБХОДОВ И ППР (СПРИНТ 7) ====================

export const MAINTENANCE_CATEGORIES = [
  'GATES',
  'DRAINAGE',
  'FIRE',
  'VENTILATION',
  'LIGHTING',
  'TEMPERATURE',
  'OTHER',
] as const;
export const MAINTENANCE_SCHEDULES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export const MAINTENANCE_LOG_STATUSES = ['OK', 'ISSUE_FOUND'] as const;

export const maintenanceCategorySchema = z.enum(MAINTENANCE_CATEGORIES);
export const maintenanceScheduleSchema = z.enum(MAINTENANCE_SCHEDULES);
export const maintenanceLogStatusSchema = z.enum(MAINTENANCE_LOG_STATUSES);

/** Пункт чек-листа: охрана отмечает каждый пункт, а не только общий статус. */
export const maintenanceCheckItemSchema = z.object({
  label: z.string().trim().min(2, 'Название пункта слишком короткое').max(200),
});

export const createMaintenanceTaskSchema = z.object({
  title: z.string().trim().min(3, 'Название слишком короткое').max(160),
  category: maintenanceCategorySchema,
  schedule: maintenanceScheduleSchema,
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(maintenanceCheckItemSchema).max(30).default([]),
  isActive: z.boolean().optional().default(true),
});

export const updateMaintenanceTaskSchema = createMaintenanceTaskSchema.partial();

export const maintenanceCheckResultSchema = z.object({
  itemId: z.string().uuid(),
  status: maintenanceLogStatusSchema,
  comment: z.string().trim().max(300).nullable().optional(),
});

export const createMaintenanceLogSchema = z.object({
  taskId: z.string().uuid(),
  status: maintenanceLogStatusSchema,
  comment: z.string().trim().max(1000).nullable().optional(),
  checkResults: z.array(maintenanceCheckResultSchema).max(30).default([]),
  photoKeys: z
    .array(z.string().min(1))
    .max(3, 'Можно приложить не более 3 фотографий')
    .default([]),
  /** При ISSUE_FOUND создаётся ровно одна заявка «Обход охраны». */
  createTicket: z.boolean().optional().default(true),
});

export const maintenanceLogQuerySchema = z.object({
  taskId: z.string().uuid().optional(),
  status: maintenanceLogStatusSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

// ==================== ФИКСАЦИЯ НАРУШЕНИЙ И ПРЕДУПРЕЖДЕНИЯ ====================

export const VIOLATION_CATEGORIES = [
  'PARKING_OUTSIDE',
  'CROSSING_LINE',
  'STORAGE',
  'FLUID_SPILL',
  'WASH_REPAIR',
  'UNREGISTERED_VEHICLE',
  'UNAUTHORIZED_CHARGING',
  'OTHER',
] as const;
export const VIOLATION_STATUSES = [
  'PENDING_APPROVAL',
  'WARNING_ACTIVE',
  'RESOLVED',
  'BLOCKED',
  'REJECTED',
] as const;

export const violationCategorySchema = z.enum(VIOLATION_CATEGORIES);
export const violationStatusSchema = z.enum(VIOLATION_STATUSES);

export const createViolationSchema = z
  .object({
    category: violationCategorySchema,
    /** Нарушение привязывается к месту ИЛИ к госномеру (не к обоим одновременно). */
    spotId: z.string().uuid().nullable().optional(),
    plateNumber: z.string().trim().min(4).max(24).nullable().optional(),
    description: z.string().trim().min(5, 'Опишите нарушение подробнее').max(1000),
    photoKeys: z
      .array(z.string().min(1))
      .min(1, 'Приложите хотя бы одно фото нарушения')
      .max(3, 'Можно приложить не более 3 фотографий'),
  })
  .superRefine((value, ctx) => {
    if (!value.spotId && !value.plateNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['spotId'],
        message: 'Укажите машино-место или госномер',
      });
    }
    if (value.spotId && value.plateNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['plateNumber'],
        message: 'Укажите что-то одно: место или госномер',
      });
    }
  });

export const violationQuerySchema = z.object({
  status: violationStatusSchema.optional(),
  category: violationCategorySchema.optional(),
});

const futureDateSchema = z
  .string()
  .datetime()
  .refine((value) => new Date(value).getTime() > Date.now(), {
    message: 'Срок устранения должен быть в будущем',
  });

export const approveViolationSchema = z.object({
  deadlineAt: futureDateSchema,
  comment: z.string().trim().min(3, 'Укажите, что нужно устранить').max(1000),
});

export const rejectViolationSchema = z.object({
  reason: z.string().trim().min(3, 'Укажите причину отклонения').max(1000),
});

export const confirmViolationSchema = z.object({
  comment: z.string().trim().max(1000).nullable().optional(),
});

/** Фотоотчёт пайщика обязателен: без него нарушение не уйдёт на проверку. */
export const resolveViolationSchema = z.object({
  photoKeys: z
    .array(z.string().min(1))
    .min(1, 'Приложите фотоотчёт об устранении')
    .max(3, 'Можно приложить не более 3 фотографий'),
  comment: z.string().trim().max(1000).nullable().optional(),
});

export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];
export type MaintenanceSchedule = (typeof MAINTENANCE_SCHEDULES)[number];
export type MaintenanceLogStatus = (typeof MAINTENANCE_LOG_STATUSES)[number];
export type ViolationCategory = (typeof VIOLATION_CATEGORIES)[number];
export type ViolationStatus = (typeof VIOLATION_STATUSES)[number];
export type CreateMaintenanceTaskDto = z.infer<typeof createMaintenanceTaskSchema>;
export type UpdateMaintenanceTaskDto = z.infer<typeof updateMaintenanceTaskSchema>;
export type CreateMaintenanceLogDto = z.infer<typeof createMaintenanceLogSchema>;
export type MaintenanceLogQueryDto = z.infer<typeof maintenanceLogQuerySchema>;
export type CreateViolationDto = z.infer<typeof createViolationSchema>;
export type ViolationQueryDto = z.infer<typeof violationQuerySchema>;
export type ApproveViolationDto = z.infer<typeof approveViolationSchema>;
export type RejectViolationDto = z.infer<typeof rejectViolationSchema>;
export type ConfirmViolationDto = z.infer<typeof confirmViolationSchema>;
export type ResolveViolationDto = z.infer<typeof resolveViolationSchema>;
