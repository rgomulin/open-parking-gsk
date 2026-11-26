import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { OWNER_PORTAL_ROLES, createAdSchema, createTicketSchema } from '@gsk/shared';
import type { CreateAdDto, CreateTicketDto } from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { PortalService } from './portal.service';

@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('summary')
  summary(@CurrentUser() user: RequestUser) {
    return this.portal.summary(user.sub, user.role, {
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
    });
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
    return this.portal.polls(
      {
        isMember: user.isMember,
        isOwnerNonMember: user.isOwnerNonMember,
        isStaff: user.isStaff,
      },
      user.sub,
    );
  }

  @Get('tickets')
  tickets(@CurrentUser() user: RequestUser) {
    return this.portal.tickets(user.sub, user.role);
  }

  @Post('tickets')
  createTicket(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createTicketSchema)) dto: CreateTicketDto,
  ) {
    return this.portal.createTicket(user.sub, dto, user.role);
  }

  @Get('ads')
  ads() {
    return this.portal.ads();
  }

  @Post('ads')
  createAd(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createAdSchema)) dto: CreateAdDto,
  ) {
    return this.portal.createAd(user.sub, dto);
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
