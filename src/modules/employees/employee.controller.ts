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
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { ListParams } from '../../common/decorators/list-params.decorator';
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from '../../common/interfaces/api-response.interface';
import type { ListOptions } from '../../common/pagination/pagination';
import { ApiResponse } from '../../common/utils/api-response';
import { MAX_DOCUMENT_BYTES } from '../../common/utils/file-signature';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { RequirePermission } from '../rbac/decorators/require-permission.decorator';
import { PermissionGuard } from '../rbac/guards/permission.guard';
import {
  createEmployeeSchema,
  employeeIdParamSchema,
  updateEmployeeSchema,
  type CreateEmployeeDto,
  type UpdateEmployeeDto,
} from './dto/employee.dto';
import {
  EmployeeDocumentsService,
  type UploadedDocumentFile,
} from './employee-documents.service';
import { EmployeeService } from './employee.service';
import {
  employeeDocumentView,
  employeeSummaryListView,
  employeeView,
  type EmployeeDocumentView,
  type EmployeeView,
} from './employee.view';

@Controller('employees')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class EmployeeController {
  constructor(
    private readonly employeeService: EmployeeService,
    private readonly documentsService: EmployeeDocumentsService,
  ) {}

  @Get('me')
  @RequirePermission('employees', 'view')
  public async me(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<EmployeeView>> {
    const emp = await this.employeeService.getMyProfile(actor, tenantId);
    return ApiResponse.success(employeeView(emp), 'Current employee profile retrieved successfully');
  }

  @Get()
  @RequirePermission('employees', 'view')
  public async list(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
    @Query('employmentType') employmentType?: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<ApiPaginatedResponse<EmployeeView>> {
    const { page, ctx } = await this.employeeService.list(actor, tenantId, list, {
      departmentId,
      status,
      employmentType,
      includeArchived: includeArchived === 'true',
    });
    return ApiResponse.paginated(
      employeeSummaryListView(page.items, {
        redactPrivateForManager: ctx.scope === 'team',
        selfEmployeeId: ctx.employee?.id,
      }),
      page.total,
      list,
      'Employees retrieved successfully',
    );
  }

  @Post('search')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('employees', 'view')
  public search(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<EmployeeView>> {
    return this.list(actor, tenantId, list);
  }

  @Post()
  @RequirePermission('employees', 'create')
  @ValidateRequest(createEmployeeSchema)
  public async create(
    @Body() body: CreateEmployeeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<EmployeeView>> {
    const emp = await this.employeeService.create(actor, body, tenantId, req.requestId);
    return ApiResponse.success(employeeView(emp), 'Employee created successfully');
  }

  @Get(':id')
  @RequirePermission('employees', 'view')
  @ValidateRequest(employeeIdParamSchema)
  public async getById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<EmployeeView>> {
    const { employee, ctx } = await this.employeeService.getById(actor, id, tenantId);
    return ApiResponse.success(
      employeeView(employee, {
        redactPrivateForManager: ctx.scope === 'team',
        selfEmployeeId: ctx.employee?.id,
      }),
      'Employee retrieved successfully',
    );
  }

  @Put(':id')
  @RequirePermission('employees', 'edit')
  @ValidateRequest(updateEmployeeSchema)
  public async replace(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<EmployeeView>> {
    const { employee, ctx } = await this.employeeService.update(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(
      employeeView(employee, {
        redactPrivateForManager: ctx.scope === 'team',
        selfEmployeeId: ctx.employee?.id,
      }),
      'Employee updated successfully',
    );
  }

  @Patch(':id')
  @RequirePermission('employees', 'edit')
  @ValidateRequest(updateEmployeeSchema)
  public async update(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeDto,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<EmployeeView>> {
    const { employee, ctx } = await this.employeeService.update(
      actor,
      id,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(
      employeeView(employee, {
        redactPrivateForManager: ctx.scope === 'team',
        selfEmployeeId: ctx.employee?.id,
      }),
      'Employee updated successfully',
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('employees', 'delete')
  @ValidateRequest(employeeIdParamSchema)
  public async archive(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<void> {
    await this.employeeService.archive(actor, id, tenantId, req.requestId);
  }

  @Get(':id/documents')
  @RequirePermission('documents', 'view')
  @ValidateRequest(employeeIdParamSchema)
  public async listDocuments(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<EmployeeDocumentView[]>> {
    const docs = await this.documentsService.listForEmployee(actor, id, tenantId);
    return ApiResponse.success(
      docs.map(employeeDocumentView),
      'Employee documents retrieved successfully',
    );
  }

  @Post(':id/documents')
  @RequirePermission('documents', 'create')
  @ValidateRequest(employeeIdParamSchema)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES } }))
  public async uploadDocument(
    @Param('id') id: string,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body() body: Record<string, unknown>,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<ApiSuccessResponse<EmployeeDocumentView>> {
    const doc = await this.documentsService.upload(
      actor,
      id,
      file,
      body,
      tenantId,
      req.requestId,
    );
    return ApiResponse.success(employeeDocumentView(doc), 'Document uploaded successfully');
  }
}
