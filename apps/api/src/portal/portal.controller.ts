import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  adQuerySchema,
  createAdSchema,
  createTicketSchema,
  createVehicleSchema,
  notifyBlockSchema,
  OWNER_PORTAL_ROLES,
  resolveViolationSchema,
  setAdActiveSchema,
} from '@gsk/shared';
import type {
  AdQueryDto,
  CreateAdDto,
  CreateTicketDto,
  CreateVehicleDto,
  NotifyBlockDto,
  PersonFlags,
  ResolveViolationDto,
  SetAdActiveDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import {
  TICKET_PHOTO_MAX_BYTES,
  TICKET_PHOTO_MAX_COUNT,
  TICKET_PHOTO_MIME_TYPES,
} from '../storage/storage.service';
import { PortalService } from './portal.service';

const ticketPhotos = FilesInterceptor('photos', TICKET_PHOTO_MAX_COUNT, {
  storage: memoryStorage(),
  limits: { fileSize: TICKET_PHOTO_MAX_BYTES, files: TICKET_PHOTO_MAX_COUNT },
  fileFilter: (_request, file, callback) => {
    if (!(TICKET_PHOTO_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(
        new BadRequestException('Можно загрузить только JPG, PNG, WebP или HEIC'),
        false,
      );
      return;
    }
    callback(null, true);
  },
});

const flagsOf = (user: RequestUser): PersonFlags => ({
  isMember: user.isMember,
  isOwnerNonMember: user.isOwnerNonMember,
  isStaff: user.isStaff,
});

@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('summary')
  summary(@CurrentUser() user: RequestUser) {
    return this.portal.summary(user.sub, user.role, flagsOf(user));
  }

  @Get('spots')
  spots(@CurrentUser() user: RequestUser) {
    return this.portal.spots(user.sub, user.role);
  }

  @Get('invoices')
  invoices(@CurrentUser() user: RequestUser) {
    return this.portal.invoices(user.sub, user.role);
  }

  @Get('polls')
  @Roles(...OWNER_PORTAL_ROLES)
  polls(@CurrentUser() user: RequestUser) {
    return this.portal.polls(flagsOf(user), user.sub);
  }

  @Get('tickets')
  tickets(@CurrentUser() user: RequestUser) {
    return this.portal.tickets(user.sub);
  }

  @Post('tickets')
  createTicket(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createTicketSchema)) dto: CreateTicketDto,
  ) {
    return this.portal.createTicket(user.sub, dto, user.role);
  }

  /** Сначала загружаем фото, затем передаём полученные ключи в POST /portal/tickets. */
  @Post('tickets/photos')
  @UseInterceptors(ticketPhotos)
  async uploadTicketPhotos(
    @CurrentUser() user: RequestUser,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new BadRequestException('Выберите фото');
    return { keys: await this.portal.uploadTicketPhotos(user.sub, files) };
  }

  @Get('ads')
  ads(@CurrentUser() user: RequestUser, @Query(new ZodPipe(adQuerySchema)) query: AdQueryDto) {
    return this.portal.ads(user.sub, flagsOf(user), query);
  }

  @Post('ads')
  createAd(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createAdSchema)) dto: CreateAdDto,
  ) {
    return this.portal.createAd(user.sub, dto, flagsOf(user));
  }

  @Patch('ads/:id')
  setAdActive(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodPipe(setAdActiveSchema)) dto: SetAdActiveDto,
  ) {
    return this.portal.setAdActive(user.sub, id, dto.isActive);
  }

  @Delete('ads/:id')
  deleteAd(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.portal.deleteAd(user.sub, id);
  }

  @Get('vehicles')
  vehicles(@CurrentUser() user: RequestUser) {
    return this.portal.vehicles(user.sub);
  }

  @Post('vehicles')
  addVehicle(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createVehicleSchema)) dto: CreateVehicleDto,
  ) {
    return this.portal.addVehicle(user.sub, dto);
  }

  @Delete('vehicles/:id')
  deleteVehicle(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.portal.deleteVehicle(user.sub, id);
  }

  /** Доступно всем авторизованным, включая SECURITY; ответ обезличен (152-ФЗ). */
  @Post('vehicles/notify-block')
  notifyBlock(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(notifyBlockSchema)) dto: NotifyBlockDto,
  ) {
    return this.portal.notifyBlock(user.sub, dto);
  }

  // ---------------------- СПРИНТ 7: ПРЕДУПРЕЖДЕНИЯ ------------------------

  @Get('violations')
  @Roles(...OWNER_PORTAL_ROLES)
  violations(@CurrentUser() user: RequestUser) {
    return this.portal.portalViolations(user.sub);
  }

  @Post('violations/photos')
  @Roles(...OWNER_PORTAL_ROLES)
  @UseInterceptors(ticketPhotos)
  async uploadViolationPhotos(
    @CurrentUser() user: RequestUser,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    return { keys: await this.portal.uploadViolationPhotos(user.sub, files) };
  }

  @Post('violations/:id/resolve')
  @Roles(...OWNER_PORTAL_ROLES)
  resolveViolation(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodPipe(resolveViolationSchema)) dto: ResolveViolationDto,
  ) {
    return this.portal.resolveViolation(user.sub, id, dto);
  }

  @Get('notifications')
  notifications(@CurrentUser() user: RequestUser) {
    return this.portal.notifications(user.sub);
  }

  @Patch('notifications/:id/read')
  markRead(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.portal.markNotificationRead(user.sub, id);
  }
}
