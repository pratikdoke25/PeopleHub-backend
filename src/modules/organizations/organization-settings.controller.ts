import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import {
  updateOrganizationSettingsSchema,
  type UpdateOrganizationSettingsDto,
} from './dto/organization.dto';
import { OrganizationService } from './organization.service';
import {
  organizationSettingsView,
  type OrganizationSettingsView,
} from './organization.view';

/** Current organization settings: /api/v1/organization. */
@Controller('organization')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class OrganizationSettingsController {
  constructor(private readonly organizationService: OrganizationService) {}

  @Get()
  @RequirePermission('organization', 'view')
  public async getSettings(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<OrganizationSettingsView>> {
    const org = await this.organizationService.getCurrentSettings(actor, tenantId);
    return ApiResponse.success(
      organizationSettingsView(org),
      'Organization settings retrieved successfully',
    );
  }

  @Patch()
  @RequirePermission('organization', 'edit')
  @ValidateRequest(updateOrganizationSettingsSchema)
  public async updateSettings(
    @Body() body: UpdateOrganizationSettingsDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<OrganizationSettingsView>> {
    const org = await this.organizationService.updateCurrentSettings(
      actor,
      tenantId,
      body,
      req.requestId,
    );
    return ApiResponse.success(
      organizationSettingsView(org),
      'Organization settings updated successfully',
    );
  }
}
