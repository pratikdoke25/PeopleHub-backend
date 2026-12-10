import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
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
import { reportKindParamSchema, type ReportKind } from './dto/reporting.dto';
import { ReportingService } from './reporting.service';

@Controller('reports')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class ReportsController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get(':kind')
  @RequirePermission('reports', 'view')
  @ValidateRequest(reportKindParamSchema)
  public async getReport(
    @Param('kind') kind: ReportKind,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('period') period?: string,
  ): Promise<
    ApiSuccessResponse<{ kind: ReportKind; headers: string[]; rows: Record<string, unknown>[] }>
  > {
    const report = await this.reportingService.getReport(actor, kind, tenantId, {
      dateFrom,
      dateTo,
      departmentId,
      status,
      period,
    });
    return ApiResponse.success(report, 'Report generated successfully');
  }

  @Get(':kind/export')
  @RequirePermission('reports', 'view')
  @ValidateRequest(reportKindParamSchema)
  public async exportReport(
    @Param('kind') kind: ReportKind,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Res() res: Response,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('period') period?: string,
  ): Promise<void> {
    const { filename, csv } = await this.reportingService.exportReportCsv(
      actor,
      kind,
      tenantId,
      { dateFrom, dateTo, departmentId, status, period },
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }
}
