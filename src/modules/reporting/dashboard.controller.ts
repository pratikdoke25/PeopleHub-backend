import { Controller, Get, UseGuards } from '@nestjs/common';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiResponse } from '../../common/utils/api-response';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import { ReportingService } from './reporting.service';

@Controller('dashboard')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class DashboardController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get()
  public async getDashboard(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<Record<string, unknown>>> {
    const data = await this.reportingService.getDashboard(actor, tenantId);
    return ApiResponse.success(data, 'Dashboard retrieved successfully');
  }
}
