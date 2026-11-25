import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  DEADLINE_EDITOR_ROLES,
  SETTINGS_EDITOR_ROLES,
  meterDeadlineSchema,
  updateSettingsSchema,
} from '@gsk/shared';
import type { MeterDeadlineDto, UpdateSettingsDto } from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly prisma: PrismaService) {}

  private readonly where = { id: 1 };

  /** Поднабор настроек для формы передачи показаний (доступен всем авторизованным). */
  @Get('public')
  getPublic() {
    return this.prisma.systemSettings.findUnique({
      where: this.where,
      select: {
        requireMeterPhoto: true,
        meterSubmissionDeadlineDay: true,
        electricityT1Kopecks: true,
        electricityT2Kopecks: true,
      },
    });
  }

  /** Срок сдачи могут менять администратор, председатель и бухгалтер. */
  @Patch('meter-deadline')
  @Roles(...DEADLINE_EDITOR_ROLES)
  updateDeadline(@Body(new ZodPipe(meterDeadlineSchema)) dto: MeterDeadlineDto) {
    return this.prisma.systemSettings.update({ where: this.where, data: dto });
  }

  /** Полные настройки ГСК (тарифы, реквизиты, настройки показаний) — ADMIN и бухгалтер. */
  @Get()
  @Roles(...SETTINGS_EDITOR_ROLES)
  get() {
    return this.prisma.systemSettings.findUnique({ where: this.where });
  }

  @Patch()
  @Roles(...SETTINGS_EDITOR_ROLES)
  update(@Body(new ZodPipe(updateSettingsSchema)) dto: UpdateSettingsDto) {
    return this.prisma.systemSettings.update({ where: this.where, data: dto });
  }
}
