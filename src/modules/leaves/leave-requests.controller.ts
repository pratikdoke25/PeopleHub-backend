import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
  createLeaveRequestSchema,
  reviewLeaveRequestSchema,
  uuidParamSchema,
  type CreateLeaveRequestDto,
  type ReviewLeaveRequestDto,
} from './dto/leaves.dto';
import { LeavesService } from './leaves.service';
import { leaveRequestView, type LeaveRequestView } from './leaves.view';

@Controller('leave-requests')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class LeaveRequestsController {
  constructor(private readonly leavesService: LeavesService) {}

  @Get()
  @RequirePermission('leaves', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('employeeId') employeeId?: string,
    @Query('leaveTypeId') leaveTypeId?: string,
    @Query('status') status?: string,
    @Query('year') year?: string,
  ): Promise<ApiPaginatedResponse<LeaveRequestView>> {
    const parsedYear = year ? Number(year) : undefined;
    const { items, total } = await this.leavesService.listLeaveRequests(actor, tenantId, list, {
      employeeId,
      leaveTypeId,
      status,
      year: parsedYear !== undefined && Number.isInteger(parsedYear) ? parsedYear : undefined,
    });
    return ApiResponse.paginated(
      items.map(leaveRequestView),
      total,
      list,
      'Leave requests retrieved successfully',
    );
  }

  @Post()
  @RequirePermission('leaves', 'create')
  @ValidateRequest(createLeaveRequestSchema)
  public async create(
    @Body() body: CreateLeaveRequestDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveRequestView>> {
    const lr = await this.leavesService.createLeaveRequest(actor, body, tenantId, req.requestId);
    return ApiResponse.success(leaveRequestView(lr), 'Leave request submitted successfully');
  }

  @Get(':id')
  @RequirePermission('leaves', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<LeaveRequestView>> {
    const lr = await this.leavesService.getLeaveRequest(actor, id, tenantId);
    return ApiResponse.success(leaveRequestView(lr), 'Leave request retrieved successfully');
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(reviewLeaveRequestSchema)
  public async approve(
    @Param('id') id: string,
    @Body() body: ReviewLeaveRequestDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveRequestView>> {
    const lr = await this.leavesService.approveLeaveRequest(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(leaveRequestView(lr), 'Leave request approved');
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(reviewLeaveRequestSchema)
  public async reject(
    @Param('id') id: string,
    @Body() body: ReviewLeaveRequestDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveRequestView>> {
    const lr = await this.leavesService.rejectLeaveRequest(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(leaveRequestView(lr), 'Leave request rejected');
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('leaves', 'create')
  @ValidateRequest(uuidParamSchema)
  public async cancel(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveRequestView>> {
    const lr = await this.leavesService.cancelLeaveRequest(actor, id, tenantId, req.requestId);
    return ApiResponse.success(leaveRequestView(lr), 'Leave request cancelled');
  }
}
