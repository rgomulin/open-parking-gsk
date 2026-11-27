import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  createMaintenanceLogSchema,
  createViolationSchema,
  maintenanceLogQuerySchema,
  UserRole,
  violationQuerySchema,
} from '@gsk/shared';
import type {
  CreateMaintenanceLogDto,
  CreateViolationDto,
  MaintenanceLogQueryDto,
  ViolationQueryDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import {
  TICKET_PHOTO_MAX_BYTES,
  TICKET_PHOTO_MAX_COUNT,
  TICKET_PHOTO_MIME_TYPES,
} from '../storage/storage.service';
import { SecurityService } from './security.service';

const photos = FilesInterceptor('photos', TICKET_PHOTO_MAX_COUNT, {
  storage: memoryStorage(),
  limits: { fileSize: TICKET_PHOTO_MAX_BYTES, files: TICKET_PHOTO_MAX_COUNT },
  fileFilter: (_request, file, callback) => {
    if (!(TICKET_PHOTO_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(new BadRequestException('Можно загрузить только JPG, PNG, WebP или HEIC'), false);
      return;
    }
    callback(null, true);
  },
});

/** Рабочее место охраны: обходы/ППР и фиксация нарушений. */
@Controller('security')
@Roles(UserRole.SECURITY)
export class SecurityController {
  constructor(private readonly security: SecurityService) {}

  @Get('spots')
  spots() {
    return this.security.spots();
  }

  @Get('maintenance/tasks')
  maintenanceTasks() {
    return this.security.maintenanceTasks();
  }

  @Get('maintenance/logs')
  maintenanceLogs(
    @Query(new ZodPipe(maintenanceLogQuerySchema)) query: MaintenanceLogQueryDto,
  ) {
    return this.security.maintenanceLogs(query);
  }

  @Post('maintenance/photos')
  @UseInterceptors(photos)
  async uploadMaintenancePhotos(
    @CurrentUser() user: RequestUser,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return { keys: await this.security.uploadMaintenancePhotos(user.sub, files) };
  }

  @Post('maintenance/logs')
  createMaintenanceLog(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createMaintenanceLogSchema)) dto: CreateMaintenanceLogDto,
  ) {
    return this.security.createMaintenanceLog(user.sub, dto);
  }

  @Post('violations/photos')
  @UseInterceptors(photos)
  async uploadViolationPhotos(
    @CurrentUser() user: RequestUser,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return { keys: await this.security.uploadViolationPhotos(user.sub, files) };
  }

  @Get('violations')
  violations(
    @CurrentUser() user: RequestUser,
    @Query(new ZodPipe(violationQuerySchema)) query: ViolationQueryDto,
  ) {
    return this.security.violations(query, user.sub);
  }

  @Post('violations')
  createViolation(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createViolationSchema)) dto: CreateViolationDto,
  ) {
    return this.security.createViolation(user.sub, dto);
  }
}
