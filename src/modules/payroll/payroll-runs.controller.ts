import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ListParams } from '../../common/decorators/list-params.decorator';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from '../../common/interfaces/api-response.interface';
import type { ListOptions } from '../../common/pagination/pagination';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import {
  createPayrollRunSchema,
  recordPaymentSchema,
  uuidParamSchema,
  type CreatePayrollRunDto,
  type RecordPaymentDto,
} from './dto/payroll.dto';
import { PayrollService } from './payroll.service';
import {
  payrollItemView,
  payrollRunView,
  type PayrollItemView,
  type PayrollRunView,
} from './payroll.view';

@Controller('payroll-runs')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class PayrollRunsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<PayrollRunView>> {
    const { items, total } = await this.payrollService.listPayrollRuns(actor, tenantId, list);
    return ApiResponse.paginated(
      items.map(payrollRunView),
      total,
      list,
      'Payroll runs retrieved successfully',
    );
  }

  @Post()
  @RequirePermission('payroll', 'create')
  @ValidateRequest(createPayrollRunSchema)
  public async create(
    @Body() body: CreatePayrollRunDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<PayrollRunView>> {
    const run = await this.payrollService.createPayrollRun(actor, body, tenantId, req.requestId);
    return ApiResponse.success(payrollRunView(run), 'Payroll run created successfully');
  }

  @Get(':id')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<PayrollRunView>> {
    const run = await this.payrollService.getPayrollRun(actor, id, tenantId);
    return ApiResponse.success(payrollRunView(run), 'Payroll run retrieved successfully');
  }

  @Post(':id/calculate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('payroll', 'edit')
  @ValidateRequest(uuidParamSchema)
  public async calculate(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<PayrollRunView>> {
    const run = await this.payrollService.calculateRun(actor, id, tenantId, req.requestId);
    return ApiResponse.success(payrollRunView(run), 'Payroll run calculated successfully');
  }

  @Post(':id/finalize')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('payroll', 'edit')
  @ValidateRequest(uuidParamSchema)
  public async finalize(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<PayrollRunView>> {
    const run = await this.payrollService.finalizeRun(actor, id, tenantId, req.requestId);
    return ApiResponse.success(payrollRunView(run), 'Payroll run finalized successfully');
  }

  @Post(':id/record-payment')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('payroll', 'edit')
  @ValidateRequest(recordPaymentSchema)
  public async recordPayment(
    @Param('id') id: string,
    @Body() body: RecordPaymentDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<PayrollRunView>> {
    const run = await this.payrollService.recordPayment(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(payrollRunView(run), 'Payroll payment recorded successfully');
  }

  @Get(':id/items')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async listItems(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<PayrollItemView[]>> {
    const items = await this.payrollService.listRunItems(actor, id, tenantId);
    return ApiResponse.success(
      items.map(payrollItemView),
      'Payroll items retrieved successfully',
    );
  }

  @Get(':id/summary')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async summary(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ) {
    const data = await this.payrollService.getRunSummary(actor, id, tenantId);
    return ApiResponse.success(data, 'Payroll summary retrieved successfully');
  }
}
