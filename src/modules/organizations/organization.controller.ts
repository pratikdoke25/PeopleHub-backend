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
import { ValidateRequest } from '../../common/decorators/validate-request.decorator';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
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

  /** List all organizations (super admin only). */
  @Get()
  @UseGuards(RolesGuard)
  @Roles('super_admin')
  public async getAllOrganizations(
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<OrganizationView[]>> {
    const orgs = await this.organizationService.getAllOrganizations(actor);
    return ApiResponse.success(organizationListView(orgs), 'Organizations retrieved successfully');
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
