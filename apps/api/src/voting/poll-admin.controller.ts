import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  GOVERNANCE_MANAGER_ROLES,
  addPollOptionSchema,
  addPollQuestionSchema,
  createPollSchema,
  pollStatusSchema,
  updatePollSchema,
} from '@gsk/shared';
import type {
  AddPollOptionDto,
  AddPollQuestionDto,
  CreatePollDto,
  PollResultsView,
  PollStatusDto,
  UpdatePollDto,
} from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { PollAdminService } from './poll-admin.service';
import { VotingService } from './voting.service';

/** Управление собраниями: только правление, председатель и администратор. */
@Controller('admin/polls')
@Roles(...GOVERNANCE_MANAGER_ROLES)
export class PollAdminController {
  constructor(
    private readonly polls: PollAdminService,
    private readonly voting: VotingService,
  ) {}

  @Get()
  list() {
    return this.polls.list();
  }

  @Post()
  create(@Body(new ZodPipe(createPollSchema)) dto: CreatePollDto) {
    return this.polls.create(dto);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.polls.detail(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodPipe(updatePollSchema)) dto: UpdatePollDto,
  ) {
    return this.polls.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string): Promise<{ id: string }> {
    return this.polls.remove(id);
  }

  @Post(':id/status')
  changeStatus(
    @Param('id') id: string,
    @Body(new ZodPipe(pollStatusSchema)) dto: PollStatusDto,
  ) {
    return this.polls.changeStatus(id, dto);
  }

  @Post(':id/questions')
  addQuestion(
    @Param('id') id: string,
    @Body(new ZodPipe(addPollQuestionSchema)) dto: AddPollQuestionDto,
  ) {
    return this.polls.addQuestion(id, dto);
  }

  @Post(':id/questions/:questionId/options')
  addOption(
    @Param('id') id: string,
    @Param('questionId') questionId: string,
    @Body(new ZodPipe(addPollOptionSchema)) dto: AddPollOptionDto,
  ) {
    return this.polls.addOption(id, questionId, dto);
  }

  @Get(':id/results')
  results(@Param('id') id: string): Promise<PollResultsView> {
    return this.voting.results(id);
  }

  @Get(':id/export.xlsx')
  async export(@Param('id') id: string, @Res() response: Response): Promise<void> {
    const buffer = await this.polls.exportRegistry(id);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader('Content-Disposition', `attachment; filename="resheniya_${id.slice(0, 8)}.xlsx"`);
    response.send(buffer);
  }

  @Get(':id/protocol.pdf')
  async protocol(@Param('id') id: string, @Res() response: Response): Promise<void> {
    const buffer = await this.polls.protocolPdf(id);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Disposition', `attachment; filename="protocol_${id.slice(0, 8)}.pdf"`);
    response.send(buffer);
  }
}
