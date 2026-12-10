import { Injectable, Optional } from '@nestjs/common';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { AuditService } from '../../common/services/audit.service';
import { isUniqueViolation } from '../../database';
import type { AuthUser } from '../auth/auth.types';
import { RbacRepository } from '../rbac/rbac.repository';
import type {
  CreateOrganizationDto,
  UpdateOrganizationDto,
  UpdateOrganizationSettingsDto,
} from './dto/organization.dto';
import type { Organization } from './entities/organization.entity';
import { OrganizationRepository } from './organization.repository';

const orgNotFound = (id: string) => new NotFoundError(`Organization with id '${id}' not found`);

const slugTaken = (slug: string) =>
  new ConflictError(`Organization with slug '${slug}' already exists`);

const slugify = (text: string): string =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

const timeToMinutes = (t: string): number => {
  const [h = '0', m = '0'] = t.split(':');
  return Number(h) * 60 + Number(m);
};

@Injectable()
export class OrganizationService {
  constructor(
    private readonly organizations: OrganizationRepository,
    @Optional() private readonly rbac?: RbacRepository,
    @Optional() private readonly audit?: AuditService,
  ) {}

  public async getAllOrganizations(
    actor: AuthUser,
    list: ListOptions = {},
  ): Promise<Page<Organization>> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can view all organizations');
    }
    return this.organizations.findPage(list);
  }

  public async getOrganizationById(actor: AuthUser, id: string): Promise<Organization> {
    if (actor.role !== 'super_admin' && actor.organizationId !== id) {
      throw orgNotFound(id);
    }

    const org = await this.organizations.findById(id);
    if (!org) {
      throw orgNotFound(id);
    }
    return org;
  }

  public async getCurrentSettings(actor: AuthUser, tenantId?: string): Promise<Organization> {
    const id = actor.role === 'super_admin' ? (tenantId ?? actor.organizationId) : actor.organizationId;
    if (!id) {
      throw new ForbiddenError('Organization context is required');
    }
    const org = await this.organizations.findById(id);
    if (!org) {
      throw orgNotFound(id);
    }
    return org;
  }

  public async updateCurrentSettings(
    actor: AuthUser,
    tenantId: string | undefined,
    input: UpdateOrganizationSettingsDto,
    requestId?: string,
  ): Promise<Organization> {
    const existing = await this.getCurrentSettings(actor, tenantId);
    const nextStart = input.shiftStart ?? existing.shiftStart;
    const nextEnd = input.shiftEnd ?? existing.shiftEnd;
    const nextBreak = input.breakMinutes ?? existing.breakMinutes;

    const shiftDuration = timeToMinutes(nextEnd) - timeToMinutes(nextStart);
    if (shiftDuration <= 0) {
      throw new BadRequestError('shiftEnd must be later than shiftStart');
    }
    if (nextBreak >= shiftDuration) {
      throw new BadRequestError('breakMinutes must be shorter than total shift duration');
    }

    if (input.timezone !== undefined) {
      try {
        Intl.DateTimeFormat(undefined, { timeZone: input.timezone });
      } catch {
        throw new BadRequestError(`Invalid timezone '${input.timezone}'`);
      }
    }

    const updated = await this.organizations.update(existing.id, {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.industry !== undefined && { industry: input.industry }),
      ...(input.email !== undefined && { email: input.email }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.address !== undefined && { address: input.address }),
      ...(input.timezone !== undefined && { timezone: input.timezone }),
      ...(input.managerScope !== undefined && { managerScope: input.managerScope }),
      ...(input.shiftStart !== undefined && { shiftStart: input.shiftStart }),
      ...(input.shiftEnd !== undefined && { shiftEnd: input.shiftEnd }),
      ...(input.breakMinutes !== undefined && { breakMinutes: input.breakMinutes }),
      ...(input.lateGraceMinutes !== undefined && { lateGraceMinutes: input.lateGraceMinutes }),
      ...(input.workingDays !== undefined && { workingDays: input.workingDays }),
      ...(input.payrollCurrency !== undefined && { payrollCurrency: input.payrollCurrency }),
    });

    if (!updated) {
      throw orgNotFound(existing.id);
    }

    if (this.audit) {
      await this.audit.record({
        organizationId: existing.id,
        actorId: actor.id,
        action: 'organization.settings_updated',
        targetType: 'organization',
        targetId: existing.id,
        details: { updatedFields: Object.keys(input) },
        requestId,
      });
    }

    return updated;
  }

  public async createOrganization(
    actor: AuthUser,
    input: CreateOrganizationDto,
  ): Promise<Organization> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can create organizations');
    }

    const slug = input.slug?.trim().toLowerCase() || slugify(input.name);
    if (!slug) {
      throw new BadRequestError('Could not generate a slug from the name; please provide a slug');
    }
    if (await this.organizations.findBySlug(slug)) {
      throw slugTaken(slug);
    }

    try {
      const org = await this.organizations.create({ name: input.name.trim(), slug });
      if (this.rbac) {
        await this.rbac.ensureOrganizationDefaultRoles(org.id);
      }
      return org;
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken(slug);
      throw error;
    }
  }

  public async updateOrganization(
    actor: AuthUser,
    id: string,
    input: UpdateOrganizationDto,
  ): Promise<Organization> {
    if (actor.role !== 'super_admin' && actor.organizationId !== id) {
      throw orgNotFound(id);
    }

    const existing = await this.organizations.findById(id);
    if (!existing) {
      throw orgNotFound(id);
    }

    let slug: string | undefined;
    if (input.slug !== undefined) {
      slug = input.slug.trim().toLowerCase();
      if (slug !== existing.slug && (await this.organizations.findBySlug(slug))) {
        throw slugTaken(slug);
      }
    }

    let updated: Organization | null;
    try {
      updated = await this.organizations.update(id, {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(slug !== undefined && { slug }),
      });
    } catch (error) {
      if (isUniqueViolation(error) && slug) throw slugTaken(slug);
      throw error;
    }

    if (!updated) {
      throw orgNotFound(id);
    }
    return updated;
  }

  public async deleteOrganization(actor: AuthUser, id: string): Promise<void> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can delete organizations');
    }

    const deleted = await this.organizations.delete(id);
    if (!deleted) {
      throw orgNotFound(id);
    }
  }
}
