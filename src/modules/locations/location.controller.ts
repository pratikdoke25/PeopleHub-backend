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
import { TenantId } from '../auth/decorators/tenant-id.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import {
  createLocationSchema,
  locationIdParamSchema,
  updateLocationSchema,
  type CreateLocationDto,
  type UpdateLocationDto,
} from './dto/location.dto';
import { LocationService } from './location.service';
import { locationListView, locationView, type LocationView } from './location.view';

/** Multi-tenant location management: /api/v1/locations. Requires a valid access token. */
@Controller('locations')
@UseGuards(JwtAuthGuard, TenantGuard)
export class LocationController {
  constructor(private readonly locationService: LocationService) {}

  /** List locations (scoped to tenant for org users/admins, or all/filtered for super admin). */
  @Get()
  public async getAllLocations(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<LocationView>> {
    const { items, total } = await this.locationService.getAllLocations(actor, tenantId, list);
    return ApiResponse.paginated(
      locationListView(items),
      total,
      list,
      'Locations retrieved successfully',
    );
  }

  /** Same as `GET /locations`, with `page_no`, `page_size` and `search` sent as request headers. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  public searchLocations(
    @CurrentUser() actor: AuthUser,
    @TenantId() tenantId: string | undefined,
    @ListParams() list: ListOptions,
  ): Promise<ApiPaginatedResponse<LocationView>> {
    return this.getAllLocations(actor, tenantId, list);
  }

  /** Create location (org admin within tenant, or super admin specifying organizationId). */
  @Post()
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(createLocationSchema)
  public async createLocation(
    @Body() body: CreateLocationDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<LocationView>> {
    const location = await this.locationService.createLocation(actor, body);
    return ApiResponse.success(locationView(location), 'Location created successfully');
  }

  /** Get location by ID (isolated to user's organization). */
  @Get(':id')
  @ValidateRequest(locationIdParamSchema)
  public async getLocationById(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<LocationView>> {
    const location = await this.locationService.getLocationById(actor, id);
    return ApiResponse.success(locationView(location), 'Location retrieved successfully');
  }

  /** Update location (admin within user's organization, or super admin). */
  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(updateLocationSchema)
  public async updateLocation(
    @Param('id') id: string,
    @Body() body: UpdateLocationDto,
    @CurrentUser() actor: AuthUser,
  ): Promise<ApiSuccessResponse<LocationView>> {
    const location = await this.locationService.updateLocation(actor, id, body);
    return ApiResponse.success(locationView(location), 'Location updated successfully');
  }

  /** Delete location (admin within user's organization, or super admin). */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'org_admin', 'admin')
  @ValidateRequest(locationIdParamSchema)
  public async deleteLocation(
    @Param('id') id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<void> {
    await this.locationService.deleteLocation(actor, id);
  }
}
