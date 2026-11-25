import { Body, Controller, ForbiddenException, Get, Patch } from '@nestjs/common';
import {
  DEADLINE_EDITOR_ROLES,
  SETTINGS_EDITOR_ROLES,
  meterDeadlineSchema,
  updateSettingsSchema,
  UserRole,
} from '@gsk/shared';
import type { MeterDeadlineDto, UpdateSettingsDto } from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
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

  /**
   * Настройки тарифов и реквизитов (Спринт 3): ADMIN, председатель и бухгалтер.
   * Технические настройки (voteWeightMode, requireMeterPhoto) остаются за ADMIN.
   */
  @Get()
  @Roles(...SETTINGS_EDITOR_ROLES)
  get() {
    return this.prisma.systemSettings.findUnique({ where: this.where });
  }

  @Patch()
  @Roles(...SETTINGS_EDITOR_ROLES)
  update(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(updateSettingsSchema)) dto: UpdateSettingsDto,
  ) {
    if (user.role !== UserRole.ADMIN) {
      const { voteWeightMode: _voteWeightMode, requireMeterPhoto: _requireMeterPhoto, ...allowed } =
        dto;
      if (_voteWeightMode !== undefined || _requireMeterPhoto !== undefined) {
        throw new ForbiddenException(
          'Технические настройки голосования и фото доступны только администратору',
        );
      }
      return this.prisma.systemSettings.update({ where: this.where, data: allowed });
    }
    return this.prisma.systemSettings.update({ where: this.where, data: dto });
  }
}
