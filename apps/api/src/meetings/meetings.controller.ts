import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  BOARD_MEETING_CONVENER_ROLES,
  BOARD_MEETING_ROLES,
  boardMeetingResponseSchema,
  createBoardMeetingSchema,
  scheduleBoardMeetingSchema,
} from '@gsk/shared';
import type {
  BoardMeetingEvidencePackage,
  BoardMeetingResponseDto,
  CreateBoardMeetingDto,
  ScheduleBoardMeetingDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { MeetingsService } from './meetings.service';

@Controller('board-meetings')
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}

  @Post()
  @Roles(...BOARD_MEETING_CONVENER_ROLES)
  create(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(createBoardMeetingSchema)) dto: CreateBoardMeetingDto,
  ) {
    return this.meetings.create(user.sub, dto);
  }

  @Get()
  @Roles(...BOARD_MEETING_ROLES)
  list() {
    return this.meetings.list();
  }

  @Get(':id')
  @Roles(...BOARD_MEETING_ROLES)
  get(@Param('id') id: string) {
    return this.meetings.get(id);
  }

  @Post(':id/responses')
  @Roles(...BOARD_MEETING_CONVENER_ROLES)
  respond(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodPipe(boardMeetingResponseSchema)) dto: BoardMeetingResponseDto,
  ) {
    return this.meetings.respond(id, user.sub, dto);
  }

  @Post(':id/schedule')
  @Roles(...BOARD_MEETING_CONVENER_ROLES)
  schedule(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body(new ZodPipe(scheduleBoardMeetingSchema)) dto: ScheduleBoardMeetingDto,
  ) {
    return this.meetings.schedule(id, user.sub, user.role, dto);
  }

  @Post(':id/hold')
  @Roles(...BOARD_MEETING_CONVENER_ROLES)
  hold(@Param('id') id: string) {
    return this.meetings.hold(id);
  }

  @Get(':id/evidence')
  @Roles(...BOARD_MEETING_ROLES)
  evidence(@Param('id') id: string): Promise<BoardMeetingEvidencePackage> {
    return this.meetings.evidence(id);
  }
}
