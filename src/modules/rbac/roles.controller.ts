import {
  Body,
  Controller,
  Delete,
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
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RequirePermission } from './decorators/require-permission.decorator';
import {
  createRoleSchema,
  roleIdParamSchema,
  updateRoleSchema,
  type CreateRoleDto,
  type UpdateRoleDto,
} from './dto/rbac.dto';
import { PermissionGuard } from './guards/permission.guard';
import { RbacService } from './rbac.service';
import { roleView, type RoleView } from './rbac.view';

@Controller('roles')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class RolesController {
  constructor(private readonly rbacService: RbacService) {}

  @Get()
  @RequirePermission('roles', 'view')
  public async listRoles(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<RoleView[]>> {
    const roles = await this.rbacService.listRoles(actor, tenantId);
    return ApiResponse.success(roles.map(roleView), 'Roles retrieved successfully');
  }

  @Post()
  @RequirePermission('roles', 'create')
  @ValidateRequest(createRoleSchema)
  public async createRole(
    @Body() body: CreateRoleDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<RoleView>> {
    const role = await this.rbacService.createRole(actor, body, tenantId, req.requestId);
    return ApiResponse.success(roleView(role), 'Role created successfully');
  }

  @Get(':id')
  @RequirePermission('roles', 'view')
  @ValidateRequest(roleIdParamSchema)
  public async getRole(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<RoleView>> {
    const role = await this.rbacService.getRole(actor, id, tenantId);
    return ApiResponse.success(roleView(role), 'Role retrieved successfully');
  }

  @Put(':id')
  @RequirePermission('roles', 'edit')
  @ValidateRequest(updateRoleSchema)
  public async replaceRole(
    @Param('id') id: string,
    @Body() body: UpdateRoleDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<RoleView>> {
    const role = await this.rbacService.updateRole(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(roleView(role), 'Role updated successfully');
  }

  @Patch(':id')
  @RequirePermission('roles', 'edit')
  @ValidateRequest(updateRoleSchema)
  public async updateRole(
    @Param('id') id: string,
    @Body() body: UpdateRoleDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<RoleView>> {
    const role = await this.rbacService.updateRole(actor, id, body, tenantId, req.requestId);
    return ApiResponse.success(roleView(role), 'Role updated successfully');
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('roles', 'delete')
  @ValidateRequest(roleIdParamSchema)
  public async deleteRole(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<void> {
    await this.rbacService.deleteRole(actor, id, tenantId, req.requestId);
  }
}
