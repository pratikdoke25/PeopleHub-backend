import { Injectable } from '@nestjs/common';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import type { AuthUser } from '../auth/auth.types';
import { OrganizationRepository } from '../organizations/organization.repository';
import type { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';
import type { Location } from './entities/location.entity';
import { LocationRepository } from './location.repository';

const locationNotFound = (id: string) => new NotFoundError(`Location with id '${id}' not found`);

@Injectable()
export class LocationService {
  constructor(
    private readonly locations: LocationRepository,
    private readonly organizations: OrganizationRepository,
  ) {}

  public async getAllLocations(
    actor: AuthUser,
    explicitTenantId?: string,
    list: ListOptions = {},
  ): Promise<Page<Location>> {
    if (actor.role === 'super_admin') {
      return this.locations.findPage(explicitTenantId, list);
    }

    if (!actor.organizationId) {
      throw new ForbiddenError('User is not assigned to an organization');
    }

    return this.locations.findPage(actor.organizationId, list);
  }

  public async getLocationById(actor: AuthUser, id: string): Promise<Location> {
    const orgId = actor.role === 'super_admin' ? undefined : (actor.organizationId ?? undefined);
    const location = await this.locations.findById(id, orgId);
    if (!location) {
      throw locationNotFound(id);
    }
    return location;
  }

  public async createLocation(actor: AuthUser, input: CreateLocationDto): Promise<Location> {
    const isSuperAdmin = actor.role === 'super_admin';
    const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';

    if (!isSuperAdmin && !isOrgAdmin) {
      throw new ForbiddenError('Only organization administrators can create locations');
    }

    let targetOrgId: string;
    if (isSuperAdmin) {
      if (!input.organizationId) {
        throw new BadRequestError(
          'organizationId is required when creating a location as super admin',
        );
      }
      targetOrgId = input.organizationId;
    } else {
      if (!actor.organizationId) {
        throw new ForbiddenError('User is not assigned to an organization');
      }
      targetOrgId = actor.organizationId;
    }

    const org = await this.organizations.findById(targetOrgId);
    if (!org) {
      throw new NotFoundError(`Organization with id '${targetOrgId}' not found`);
    }

    return this.locations.create({
      name: input.name.trim(),
      organizationId: targetOrgId,
      address: input.address?.trim() || null,
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      country: input.country?.trim() || 'US',
      postalCode: input.postalCode?.trim() || null,
    });
  }

  public async updateLocation(
    actor: AuthUser,
    id: string,
    input: UpdateLocationDto,
  ): Promise<Location> {
    const isSuperAdmin = actor.role === 'super_admin';
    const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';

    if (!isSuperAdmin && !isOrgAdmin) {
      throw new ForbiddenError('Only organization administrators can update locations');
    }

    const orgId = isSuperAdmin ? undefined : (actor.organizationId ?? undefined);
    const existing = await this.locations.findById(id, orgId);
    if (!existing) {
      throw locationNotFound(id);
    }

    const updated = await this.locations.update(
      id,
      {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.address !== undefined && {
          address: input.address ? input.address.trim() : null,
        }),
        ...(input.city !== undefined && { city: input.city ? input.city.trim() : null }),
        ...(input.state !== undefined && { state: input.state ? input.state.trim() : null }),
        ...(input.country !== undefined && { country: input.country.trim() }),
        ...(input.postalCode !== undefined && {
          postalCode: input.postalCode ? input.postalCode.trim() : null,
        }),
      },
      orgId,
    );

    if (!updated) {
      throw locationNotFound(id);
    }
    return updated;
  }

  public async deleteLocation(actor: AuthUser, id: string): Promise<void> {
    const isSuperAdmin = actor.role === 'super_admin';
    const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';

    if (!isSuperAdmin && !isOrgAdmin) {
      throw new ForbiddenError('Only organization administrators can delete locations');
    }

    const orgId = isSuperAdmin ? undefined : (actor.organizationId ?? undefined);
    const deleted = await this.locations.delete(id, orgId);
    if (!deleted) {
      throw locationNotFound(id);
    }
  }
}
