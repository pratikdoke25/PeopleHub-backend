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
  attendanceIdParamSchema,
  checkInSchema,
  checkOutSchema,
  createAttendanceSchema,
  updateAttendanceSchema,
  type CheckInDto,
  type CheckOutDto,
  type CreateAttendanceDto,
  type UpdateAttendanceDto,
} from './dto/attendance.dto';
import { AttendanceService, type AttendanceSummary } from './attendance.service';
import {
  attendanceRecordListView,
  attendanceRecordView,
  type AttendanceRecordView,
} from './attendance.view';

@Controller('attendance')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get()
  @RequirePermission('attendance', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('employeeId') employeeId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('status') status?: string,
  ): Promise<ApiPaginatedResponse<AttendanceRecordView>> {
    const { items, total } = await this.attendanceService.list(actor, tenantId, list, {
      employeeId,
      dateFrom,
      dateTo,
      status,
    });
    return ApiResponse.paginated(
      attendanceRecordListView(items),
      total,
      list,
      'Attendance records retrieved successfully',
    );
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('attendance', 'view')
  public search(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<AttendanceRecordView>> {
    return this.list(actor, tenantId, list);
  }

  @Get('summary')
  @RequirePermission('attendance', 'view')
  public async summary(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Query('employeeId') employeeId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ): Promise<ApiSuccessResponse<AttendanceSummary>> {
    const data = await this.attendanceService.getSummary(actor, tenantId, {
      employeeId,
      dateFrom,
      dateTo,
    });
    return ApiResponse.success(data, 'Attendance summary retrieved successfully');
  }

  @Post('check-in')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('attendance', 'create')
  @ValidateRequest(checkInSchema)
  public async checkIn(
    @Body() body: CheckInDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.checkIn(actor, body, tenantId, req.requestId);
    return ApiResponse.success(attendanceRecordView(rec), 'Checked in successfully');
  }

  @Post('check-out')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('attendance', 'create')
  @ValidateRequest(checkOutSchema)
  public async checkOut(
    @Body() body: CheckOutDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.checkOut(actor, body, tenantId, req.requestId);
    return ApiResponse.success(attendanceRecordView(rec), 'Checked out successfully');
  }

  @Post()
  @RequirePermission('attendance', 'create')
  @ValidateRequest(createAttendanceSchema)
  public async createManual(
    @Body() body: CreateAttendanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.createManual(actor, body, tenantId, req.requestId);
    return ApiResponse.success(attendanceRecordView(rec), 'Attendance record created successfully');
  }

  @Get(':id')
  @RequirePermission('attendance', 'view')
  @ValidateRequest(attendanceIdParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.getById(actor, id, tenantId);
    return ApiResponse.success(attendanceRecordView(rec), 'Attendance record retrieved successfully');
  }

  @Put(':id')
  @RequirePermission('attendance', 'edit')
  @ValidateRequest(updateAttendanceSchema)
  public async replaceManual(
    @Param('id') id: string,
    @Body() body: UpdateAttendanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.updateManual(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(attendanceRecordView(rec), 'Attendance record updated successfully');
  }

  @Patch(':id')
  @RequirePermission('attendance', 'edit')
  @ValidateRequest(updateAttendanceSchema)
  public async updateManual(
    @Param('id') id: string,
    @Body() body: UpdateAttendanceDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<AttendanceRecordView>> {
    const rec = await this.attendanceService.updateManual(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(attendanceRecordView(rec), 'Attendance record updated successfully');
  }
}
