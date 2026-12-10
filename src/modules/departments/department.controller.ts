import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { employeeSummaryListView, type EmployeeView } from '../employees/employee.view';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import { PermissionService } from '../rbac/permission.service';
import {
  createDepartmentSchema,
  departmentIdParamSchema,
  updateDepartmentSchema,
  type CreateDepartmentDto,
  type UpdateDepartmentDto,
} from './dto/department.dto';
import { DepartmentService } from './department.service';
import { departmentListView, departmentView, type DepartmentView } from './department.view';

@Controller('departments')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class DepartmentController {
  constructor(
    private readonly departmentService: DepartmentService,
    private readonly permissions: PermissionService,
  ) {}

  @Get()
  @RequirePermission('departments', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<DepartmentView>> {
    const { items, total } = await this.departmentService.list(actor, tenantId, list);
    return ApiResponse.paginated(
      departmentListView(items),
      total,
      list,
      'Departments retrieved successfully',
    );
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('departments', 'view')
  public search(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<DepartmentView>> {
    return this.list(actor, tenantId, list);
  }

  @Post()
  @RequirePermission('departments', 'create')
  @ValidateRequest(createDepartmentSchema)
  public async create(
    @Body() body: CreateDepartmentDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<DepartmentView>> {
    const created = await this.departmentService.create(actor, body, tenantId, req.requestId);
    return ApiResponse.success(departmentView(created), 'Department created successfully');
  }

  @Get(':id')
  @RequirePermission('departments', 'view')
  @ValidateRequest(departmentIdParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<DepartmentView>> {
    const dept = await this.departmentService.getById(actor, id, tenantId);
    return ApiResponse.success(departmentView(dept), 'Department retrieved successfully');
  }

  @Put(':id')
  @RequirePermission('departments', 'edit')
  @ValidateRequest(updateDepartmentSchema)
  public async replace(
    @Param('id') id: string,
    @Body() body: UpdateDepartmentDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<DepartmentView>> {
    const updated = await this.departmentService.update(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(departmentView(updated), 'Department updated successfully');
  }

  @Patch(':id')
  @RequirePermission('departments', 'edit')
  @ValidateRequest(updateDepartmentSchema)
  public async update(
    @Param('id') id: string,
    @Body() body: UpdateDepartmentDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<DepartmentView>> {
    const updated = await this.departmentService.update(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(departmentView(updated), 'Department updated successfully');
  }

  @Get(':id/employees')
  @RequirePermission('departments', 'view')
  @ValidateRequest(departmentIdParamSchema)
  public async listEmployees(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<EmployeeView>> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    const { items, total } = await this.departmentService.listEmployees(
      actor,
      id,
      tenantId,
      list,
    );
    const redactPrivate = ctx.scope === 'team';
    return ApiResponse.paginated(
      employeeSummaryListView(items, { redactPrivateForManager: redactPrivate, selfEmployeeId: ctx.employee?.id }),
      total,
      list,
      'Department employees retrieved successfully',
    );
  }
}
