import { Body, Controller, Delete, Get, Param, Patch, Query } from '@nestjs/common';
import {
  AD_MODERATOR_ROLES,
  adQuerySchema,
  ticketQuerySchema,
  TICKET_MODERATOR_ROLES,
  updateTicketSchema,
  VEHICLE_ALERT_VIEWER_ROLES,
  vehicleAlertQuerySchema,
} from '@gsk/shared';
import type {
  AdQueryDto,
  TicketQueryDto,
  UpdateTicketDto,
  VehicleAlertQueryDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { ModerationService } from './moderation.service';

/** Обработка заявок и модерация доски объявлений (Спринт 5). */
@Controller('admin')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('tickets')
  @Roles(...TICKET_MODERATOR_ROLES)
  tickets(@Query(new ZodPipe(ticketQuerySchema)) query: TicketQueryDto, @CurrentUser() user: RequestUser) {
    return this.moderation.tickets(query, user);
  }

  @Patch('tickets/:id')
  @Roles(...TICKET_MODERATOR_ROLES)
  updateTicket(
    @Param('id') id: string,
    @Body(new ZodPipe(updateTicketSchema)) dto: UpdateTicketDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.moderation.updateTicket(id, dto, user);
  }

  @Get('ads')
  @Roles(...AD_MODERATOR_ROLES)
  ads(@Query(new ZodPipe(adQuerySchema)) query: AdQueryDto) {
    return this.moderation.ads(query);
  }

  @Patch('ads/:id/hide')
  @Roles(...AD_MODERATOR_ROLES)
  hideAd(@Param('id') id: string) {
    return this.moderation.hideAd(id);
  }

  @Delete('ads/:id')
  @Roles(...AD_MODERATOR_ROLES)
  deleteAd(@Param('id') id: string) {
    return this.moderation.deleteAd(id);
  }

  /** Обращения по авто: админ, председатель и правление (не охрана, не бухгалтер). */
  @Get('vehicle-alerts')
  @Roles(...VEHICLE_ALERT_VIEWER_ROLES)
  vehicleAlerts(@Query(new ZodPipe(vehicleAlertQuerySchema)) query: VehicleAlertQueryDto) {
    return this.moderation.vehicleAlerts(query);
  }
}
