import { Body, Controller, Get, Patch } from '@nestjs/common';
import { UserRole, updateSettingsSchema } from '@gsk/shared';
import type { UpdateSettingsDto } from '@gsk/shared';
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
        electricityT1Kopecks: true,
        electricityT2Kopecks: true,
      },
    });
  }

  @Get()
  @Roles(UserRole.ADMIN)
  get() {
    return this.prisma.systemSettings.findUnique({ where: this.where });
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  update(@Body(new ZodPipe(updateSettingsSchema)) dto: UpdateSettingsDto) {
    return this.prisma.systemSettings.update({ where: this.where, data: dto });
  }
}
