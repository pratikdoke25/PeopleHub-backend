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
  UseGuards,
} from '@nestjs/common';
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
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  createOrganizationSchema,
  organizationIdParamSchema,
  updateOrganizationSchema,
  type CreateOrganizationDto,
  type UpdateOrganizationDto,
} from './dto/organization.dto';
import { OrganizationService } from './organization.service';
import { organizationListView, organizationView, type OrganizationView } from './organization.view';

/** Organization management: /api/v1/organizations. Every endpoint requires a valid access token. */
@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationController {
  constructor(private readonly organizationService: OrganizationService) {}

  /** List all organizations (super admin only); paginated and searchable via the query string. */
  @Get()
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  public async getAllOrganizations(
    @CurrentUser() actor: AuthUser,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<OrganizationView>> {
    const { items, total } = await this.organizationService.getAllOrganizations(actor, list);
    return ApiResponse.paginated(
      organizationListView(items),
      total,
      list,
      'Organizations retrieved successfully',
    );
  }

  /** Same as `GET /organizations`, with `page_no`, `page_size` and `search` as request headers. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  public searchOrganizations(
    @CurrentUser() actor: AuthUser,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<OrganizationView>> {
    return this.getAllOrganizations(actor, list);
  }

  /** Create new organization (super admin only). */
  @Post()
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ValidateRequest(createOrganizationSchema)
  public async createOrganization(
    @Body() body: CreateOrganizationDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<OrganizationView>> {
    const org = await this.organizationService.createOrganization(actor, body);
    return ApiResponse.success(organizationView(org), 'Organization created successfully');
  }

  /** Get organization by ID (super admin or members of this organization). */
  @Get(':id')
  @ValidateRequest(organizationIdParamSchema)
  public async getOrganizationById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<OrganizationView>> {
    const org = await this.organizationService.getOrganizationById(actor, id);
    return ApiResponse.success(organizationView(org), 'Organization retrieved successfully');
  }

  /** Update organization (super admin or org admin of this organization). */
  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(updateOrganizationSchema)
  public async updateOrganization(
    @Param('id') id: string,
    @Body() body: UpdateOrganizationDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<OrganizationView>> {
    const org = await this.organizationService.updateOrganization(actor, id, body);
    return ApiResponse.success(organizationView(org), 'Organization updated successfully');
  }

  /** Delete organization (super admin only). */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  @ValidateRequest(organizationIdParamSchema)
  public async deleteOrganization(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<void> {
    await this.organizationService.deleteOrganization(actor, id);
  }
}
