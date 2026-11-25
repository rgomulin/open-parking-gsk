import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import {
  METER_EDITOR_ROLES,
  METER_REPORT_ROLES,
  manualMeterReadingSchema,
  meterPeriodSchema,
  meterReportQuerySchema,
  submitMeterReadingSchema,
} from '@gsk/shared';
import type {
  ManualMeterReadingDto,
  MeterEditability,
  MeterPhotoUploadResponse,
  MeterReport,
  MeterReportQueryDto,
  MeterReadingView,
  MyMeter,
  PublicMeterSettings,
  SubmitMeterReadingDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import {
  METER_PHOTO_MAX_BYTES,
  METER_PHOTO_MIME_TYPES,
} from './meter-storage.service';
import { MetersService } from './meters.service';

const photoUpload = FileInterceptor('photo', {
  storage: memoryStorage(),
  limits: { fileSize: METER_PHOTO_MAX_BYTES, files: 1 },
  fileFilter: (_request, file, callback) => {
    if (!(METER_PHOTO_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(
        new BadRequestException('Можно загрузить только изображение JPG, PNG, WebP или HEIC'),
        false,
      );
      return;
    }
    callback(null, true);
  },
});

@Controller()
export class MetersController {
  constructor(private readonly meters: MetersService) {}

  /** Настройки, нужные форме передачи показаний (без финансовых реквизитов). */
  @Get('portal/meters/settings')
  settings(): Promise<PublicMeterSettings> {
    return this.meters.publicSettings();
  }

  @Get('portal/meters')
  myMeters(@CurrentUser() user: RequestUser): Promise<MyMeter[]> {
    return this.meters.myMeters(user.sub, user.role);
  }

  /** Можно ли менять данные за период (с учётом срока сдачи и оплаты квитанции). */
  @Get('portal/meters/:meterId/editability')
  editability(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Query('period', new ZodPipe(meterPeriodSchema)) period: string,
  ): Promise<MeterEditability> {
    return this.meters.getEditability(user.sub, user.role, meterId, period, false);
  }

  @Post('portal/meters/:meterId/photo')
  @UseInterceptors(photoUpload)
  uploadOwnPhoto(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<MeterPhotoUploadResponse> {
    if (!file) throw new BadRequestException('Выберите фото счётчика');
    return this.meters.uploadPhoto(user.sub, user.role, meterId, file);
  }

  @Post('portal/meters/:meterId/readings')
  submit(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Body(new ZodPipe(submitMeterReadingSchema)) dto: SubmitMeterReadingDto,
  ): Promise<MeterReadingView> {
    return this.meters.saveReading(user.sub, user.role, { ...dto, meterId }, false);
  }

  /** Удаление фото из уже сданных показаний (в том числе после срока сдачи). */
  @Delete('portal/meters/:meterId/readings/:period/photo')
  removeOwnPhoto(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Param('period', new ZodPipe(meterPeriodSchema)) period: string,
  ): Promise<MeterReadingView> {
    return this.meters.removePhoto(user.sub, user.role, meterId, period, false);
  }

  @Get('admin/meters/:meterId/editability')
  @Roles(...METER_EDITOR_ROLES)
  adminEditability(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Query('period', new ZodPipe(meterPeriodSchema)) period: string,
  ): Promise<MeterEditability> {
    return this.meters.getEditability(user.sub, user.role, meterId, period, true);
  }

  @Get('admin/meters/report')
  @Roles(...METER_REPORT_ROLES)
  report(
    @CurrentUser() user: RequestUser,
    @Query(new ZodPipe(meterReportQuerySchema)) query: MeterReportQueryDto,
  ): Promise<MeterReport> {
    return this.meters.report(query, user.role);
  }

  @Get('admin/meters/export')
  @Roles(...METER_REPORT_ROLES)
  async export(
    @Query(new ZodPipe(meterReportQuerySchema)) query: MeterReportQueryDto,
    @Res() response: Response,
  ): Promise<void> {
    const buffer = await this.meters.exportReport(query.period);
    const fileName = `Vedomost_schetchiki_${query.period}.xlsx`;
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    response.send(buffer);
  }

  @Post('admin/meters/:meterId/photo')
  @Roles(...METER_EDITOR_ROLES)
  @UseInterceptors(photoUpload)
  uploadManualPhoto(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<MeterPhotoUploadResponse> {
    if (!file) throw new BadRequestException('Выберите фото счётчика');
    return this.meters.uploadPhoto(user.sub, user.role, meterId, file);
  }

  @Delete('admin/meters/:meterId/readings/:period/photo')
  @Roles(...METER_EDITOR_ROLES)
  removeManualPhoto(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Param('period', new ZodPipe(meterPeriodSchema)) period: string,
  ): Promise<MeterReadingView> {
    return this.meters.removePhoto(user.sub, user.role, meterId, period, true);
  }

  /** Ручной ввод/корректировка: только председатель и администратор. */
  @Put('admin/meters/:meterId/readings')
  @Roles(...METER_EDITOR_ROLES)
  manualReading(
    @CurrentUser() user: RequestUser,
    @Param('meterId') meterId: string,
    @Body(new ZodPipe(manualMeterReadingSchema)) dto: ManualMeterReadingDto,
  ): Promise<MeterReadingView> {
    return this.meters.saveReading(user.sub, user.role, { ...dto, meterId }, true);
  }
}
