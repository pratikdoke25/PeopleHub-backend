import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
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
import { uuidParamSchema } from './dto/payroll.dto';
import { PayrollService } from './payroll.service';
import { payrollItemView, type PayrollItemView } from './payroll.view';

@Controller('payslips')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class PayslipsController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @RequirePermission('payroll', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('runId') runId?: string,
    @Query('employeeId') employeeId?: string,
    @Query('period') period?: string,
  ): Promise<ApiPaginatedResponse<PayrollItemView>> {
    const { items, total } = await this.payrollService.listPayslips(actor, tenantId, list, {
      runId,
      employeeId,
      period,
    });
    return ApiResponse.paginated(
      items.map(payrollItemView),
      total,
      list,
      'Payslips retrieved successfully',
    );
  }

  @Get(':id')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<PayrollItemView>> {
    const item = await this.payrollService.getPayslip(actor, id, tenantId);
    return ApiResponse.success(payrollItemView(item), 'Payslip retrieved successfully');
  }

  @Get(':id/download')
  @RequirePermission('payroll', 'view')
  @ValidateRequest(uuidParamSchema)
  public async download(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { filename, buffer } = await this.payrollService.downloadPayslipPdf(
      actor,
      id,
      tenantId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }
}
