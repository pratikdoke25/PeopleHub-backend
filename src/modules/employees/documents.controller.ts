import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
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
import { documentIdParamSchema } from './dto/employee.dto';
import { EmployeeDocumentsService } from './employee-documents.service';
import { employeeDocumentView, type EmployeeDocumentView } from './employee.view';

@Controller('documents')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionGuard)
export class DocumentsController {
  constructor(private readonly documentsService: EmployeeDocumentsService) {}

  @Get(':id')
  @RequirePermission('documents', 'view')
  @ValidateRequest(documentIdParamSchema)
  public async getMetadata(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
  ): Promise<ApiSuccessResponse<EmployeeDocumentView>> {
    const doc = await this.documentsService.getMetadata(actor, id, tenantId);
    return ApiResponse.success(employeeDocumentView(doc), 'Document retrieved successfully');
  }

  @Get(':id/download')
  @RequirePermission('documents', 'view')
  @ValidateRequest(documentIdParamSchema)
  public async download(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const { doc, buffer } = await this.documentsService.download(actor, id, tenantId);
    const safeName = doc.originalName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', doc.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('documents', 'delete')
  @ValidateRequest(documentIdParamSchema)
  public async delete(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @Req() req: Request,
  ): Promise<void> {
    await this.documentsService.delete(actor, id, tenantId, req.requestId);
  }
}
