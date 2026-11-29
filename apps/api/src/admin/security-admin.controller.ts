import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  approveViolationSchema,
  confirmViolationSchema,
  createMaintenanceTaskSchema,
  MAINTENANCE_EDITOR_ROLES,
  MAINTENANCE_LOG_VIEWER_ROLES,
  maintenanceLogQuerySchema,
  rejectViolationSchema,
  updateMaintenanceTaskSchema,
  VIOLATION_APPROVER_ROLES,
  violationQuerySchema,
} from '@gsk/shared';
import type {
  ApproveViolationDto,
  ConfirmViolationDto,
  CreateMaintenanceTaskDto,
  MaintenanceLogQueryDto,
  RejectViolationDto,
  UpdateMaintenanceTaskDto,
  ViolationQueryDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { SecurityAdminService } from './security-admin.service';

/** Панель правления: чек-листы обходов и цепочка предупреждений. */
@Controller('admin')
export class SecurityAdminController {
  constructor(private readonly admin: SecurityAdminService) {}

  @Get('maintenance/tasks')
  @Roles(...MAINTENANCE_LOG_VIEWER_ROLES)
  maintenanceTasks() {
    return this.admin.maintenanceTasks();
  }

  /** Журнал обходов целиком доступен председателю и правлению. */
  @Get('maintenance/logs')
  @Roles(...MAINTENANCE_LOG_VIEWER_ROLES)
  maintenanceLogs(@Query(new ZodPipe(maintenanceLogQuerySchema)) query: MaintenanceLogQueryDto) {
    return this.admin.maintenanceLogs(query);
  }

  @Post('maintenance/tasks')
  @Roles(...MAINTENANCE_EDITOR_ROLES)
  createMaintenanceTask(
    @Body(new ZodPipe(createMaintenanceTaskSchema)) dto: CreateMaintenanceTaskDto,
  ) {
    return this.admin.createMaintenanceTask(dto);
  }

  @Patch('maintenance/tasks/:id')
  @Roles(...MAINTENANCE_EDITOR_ROLES)
  updateMaintenanceTask(
    @Param('id') id: string,
    @Body(new ZodPipe(updateMaintenanceTaskSchema)) dto: UpdateMaintenanceTaskDto,
  ) {
    return this.admin.updateMaintenanceTask(id, dto);
  }

  @Get('violations')
  @Roles(...VIOLATION_APPROVER_ROLES)
  violations(@Query(new ZodPipe(violationQuerySchema)) query: ViolationQueryDto) {
    return this.admin.violations(query);
  }

  @Patch('violations/:id/approve')
  @Roles(...VIOLATION_APPROVER_ROLES)
  approveViolation(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(approveViolationSchema)) dto: ApproveViolationDto,
  ) {
    return this.admin.approveViolation(id, user.sub, dto);
  }

  @Patch('violations/:id/reject')
  @Roles(...VIOLATION_APPROVER_ROLES)
  rejectViolation(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(rejectViolationSchema)) dto: RejectViolationDto,
  ) {
    return this.admin.rejectViolation(id, user.sub, dto);
  }

  @Patch('violations/:id/confirm')
  @Roles(...VIOLATION_APPROVER_ROLES)
  confirmViolation(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(confirmViolationSchema)) dto: ConfirmViolationDto,
  ) {
    return this.admin.confirmViolation(id, user.sub, dto);
  }
}
