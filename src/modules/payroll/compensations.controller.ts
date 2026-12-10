import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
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
  createCompensationSchema,
  uuidParamSchema,
  type CreateCompensationDto,
} from './dto/payroll.dto';
import { PayrollService } from './payroll.service';
import { compensationView, type CompensationView } from './payroll.view';

@Controller('compensations')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class CompensationsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('employeeId') employeeId?: string,
  ): Promise<ApiPaginatedResponse<CompensationView>> {
    const { items, total } = await this.payrollService.listCompensations(
      actor,
      tenantId,
      list,
      employeeId,
    );
    return ApiResponse.paginated(
      items.map(compensationView),
      total,
      list,
      'Compensations retrieved successfully',
    );
  }

  @Post()
  @RequirePermission('payroll', 'create')
  @ValidateRequest(createCompensationSchema)
  public async create(
    @Body() body: CreateCompensationDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<CompensationView>> {
    const comp = await this.payrollService.createCompensation(
      actor,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(compensationView(comp), 'Compensation created successfully');
  }

  @Get(':id')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<CompensationView>> {
    const comp = await this.payrollService.getCompensation(actor, id, tenantId);
    return ApiResponse.success(compensationView(comp), 'Compensation retrieved successfully');
  }
}
