import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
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
  createLeaveTypeSchema,
  updateLeaveTypeSchema,
  uuidParamSchema,
  type CreateLeaveTypeDto,
  type UpdateLeaveTypeDto,
} from './dto/leaves.dto';
import { LeavesService } from './leaves.service';
import { leaveTypeView, type LeaveTypeView } from './leaves.view';

@Controller('leave-types')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class LeaveTypesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Get()
  @RequirePermission('leaves', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<LeaveTypeView>> {
    const { items, total } = await this.leavesService.listLeaveTypes(actor, tenantId, list);
    return ApiResponse.paginated(
      items.map(leaveTypeView),
      total,
      list,
      'Leave types retrieved successfully',
    );
  }

  @Post()
  @RequirePermission('leaves', 'create')
  @ValidateRequest(createLeaveTypeSchema)
  public async create(
    @Body() body: CreateLeaveTypeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveTypeView>> {
    const lt = await this.leavesService.createLeaveType(actor, body, tenantId, req.requestId);
    return ApiResponse.success(leaveTypeView(lt), 'Leave type created successfully');
  }

  @Get(':id')
  @RequirePermission('leaves', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<LeaveTypeView>> {
    const lt = await this.leavesService.getLeaveType(actor, id, tenantId);
    return ApiResponse.success(leaveTypeView(lt), 'Leave type retrieved successfully');
  }

  @Put(':id')
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(updateLeaveTypeSchema)
  public async replace(
    @Param('id') id: string,
    @Body() body: UpdateLeaveTypeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveTypeView>> {
    const lt = await this.leavesService.updateLeaveType(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(leaveTypeView(lt), 'Leave type updated successfully');
  }

  @Patch(':id')
  @RequirePermission('leaves', 'edit')
  @ValidateRequest(updateLeaveTypeSchema)
  public async update(
    @Param('id') id: string,
    @Body() body: UpdateLeaveTypeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<LeaveTypeView>> {
    const lt = await this.leavesService.updateLeaveType(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(leaveTypeView(lt), 'Leave type updated successfully');
  }
}
