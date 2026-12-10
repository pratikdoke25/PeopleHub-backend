import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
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
  createLeaveBalanceSchema,
  updateLeaveBalanceSchema,
  uuidParamSchema,
  type CreateLeaveBalanceDto,
  type UpdateLeaveBalanceDto,
} from './dto/leaves.dto';
import { LeavesService } from './leaves.service';
import { leaveBalanceView, type LeaveBalanceView } from './leaves.view';

@Controller('leave-balances')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class LeaveBalancesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Get()
  @RequirePermission('leaves', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('employeeId') employeeId?: string,
    @Query('leaveTypeId') leaveTypeId?: string,
    @Query('year') year?: string,
  ): Promise<ApiPaginatedResponse<LeaveBalanceView>> {
    const parsedYear = year ? Number(year) : undefined;
    const { items, total } = await this.leavesService.listLeaveBalances(actor, tenantId, list, {
      employeeId,
      leaveTypeId,
      year: parsedYear !== undefined && Number.isInteger(parsedYear) ? parsedYear : undefined,
    });
    return ApiResponse.paginated(
      items.map(leaveBalanceView),
      total,
      list,
      'Leave balances retrieved successfully',
    );
  }

  @Post()
  @RequirePermission('leaves', 'create')
  @ValidateRequest(createLeaveBalanceSchema)
  public async create(
    @Body() body: CreateLeaveBalanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveBalanceView>> {
    const lb = await this.leavesService.createLeaveBalance(actor, body, tenantId, req.requestId);
    return ApiResponse.success(leaveBalanceView(lb), 'Leave balance allocated successfully');
  }

  @Get(':id')
  @RequirePermission('leaves', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<LeaveBalanceView>> {
    const lb = await this.leavesService.getLeaveBalance(actor, id, tenantId);
    return ApiResponse.success(leaveBalanceView(lb), 'Leave balance retrieved successfully');
  }

  @Put(':id')
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(updateLeaveBalanceSchema)
  public async replace(
    @Param('id') id: string,
    @Body() body: UpdateLeaveBalanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveBalanceView>> {
    const lb = await this.leavesService.updateLeaveBalance(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(leaveBalanceView(lb), 'Leave balance updated successfully');
  }

  @Patch(':id')
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(updateLeaveBalanceSchema)
  public async update(
    @Param('id') id: string,
    @Body() body: UpdateLeaveBalanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveBalanceView>> {
    const lb = await this.leavesService.updateLeaveBalance(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(leaveBalanceView(lb), 'Leave balance updated successfully');
  }
}
