import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  applyStatementSchema,
  bankStatementSchema,
  BILLING_EDITOR_ROLES,
  createTargetFundSchema,
  generateInvoicesSchema,
  invoiceStatusSchema,
  updateTargetFundSchema,
} from '@gsk/shared';
import type {
  AdminInvoiceRow,
  ApplyStatementDto,
  BankStatementDto,
  CreateTargetFundDto,
  GenerateInvoicesDto,
  InvoiceGenerationResult,
  InvoiceStatusDto,
  PortalInvoiceView,
  StatementApplyResult,
  StatementPreview,
  TargetFundView,
  UpdateTargetFundDto,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { BillingService } from './billing.service';

/** Начисления, сверка оплат и целевые фонды (Спринт 3). */
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  // ---------- Панель управления: ADMIN / CHAIRMAN / ACCOUNTANT ----------

  @Post('admin/billing/invoices/generate')
  @Roles(...BILLING_EDITOR_ROLES)
  generate(@Body(new ZodPipe(generateInvoicesSchema)) dto: GenerateInvoicesDto): Promise<InvoiceGenerationResult> {
    return this.billing.generate(dto);
  }

  @Patch('admin/billing/invoices/:id/status')
  @Roles(...BILLING_EDITOR_ROLES)
  setStatus(
    @Param('id') id: string,
    @Body(new ZodPipe(invoiceStatusSchema)) dto: InvoiceStatusDto,
  ): Promise<AdminInvoiceRow> {
    return this.billing.setStatus(id, dto);
  }

  @Post('admin/billing/statements/preview')
  @Roles(...BILLING_EDITOR_ROLES)
  preview(@Body(new ZodPipe(bankStatementSchema)) dto: BankStatementDto): Promise<StatementPreview> {
    return this.billing.previewStatement(dto.text);
  }

  @Post('admin/billing/statements/apply')
  @Roles(...BILLING_EDITOR_ROLES)
  apply(
    @Body(new ZodPipe(applyStatementSchema)) dto: ApplyStatementDto,
  ): Promise<StatementApplyResult> {
    return this.billing.applyStatement(dto);
  }

  @Get('admin/billing/funds')
  @Roles(...BILLING_EDITOR_ROLES)
  adminFunds(): Promise<TargetFundView[]> {
    return this.billing.funds(false);
  }

  @Post('admin/billing/funds')
  @Roles(...BILLING_EDITOR_ROLES)
  createFund(
    @Body(new ZodPipe(createTargetFundSchema)) dto: CreateTargetFundDto,
  ): Promise<TargetFundView> {
    return this.billing.createFund(dto);
  }

  @Patch('admin/billing/funds/:id')
  @Roles(...BILLING_EDITOR_ROLES)
  updateFund(
    @Param('id') id: string,
    @Body(new ZodPipe(updateTargetFundSchema)) dto: UpdateTargetFundDto,
  ): Promise<TargetFundView> {
    return this.billing.updateFund(id, dto);
  }

  // ---------- Личный кабинет пайщика ----------

  @Get('portal/billing/invoices')
  invoices(@CurrentUser() user: RequestUser): Promise<PortalInvoiceView[]> {
    return this.billing.portalInvoices(user.sub, user.role);
  }

  @Post('portal/billing/invoices/:id/mark-paid')
  markPaid(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ): Promise<{ status: string }> {
    return this.billing.markPaidByOwner(user.sub, user.role, id);
  }

  @Get('portal/billing/funds')
  funds(): Promise<TargetFundView[]> {
    return this.billing.funds(true);
  }
}
