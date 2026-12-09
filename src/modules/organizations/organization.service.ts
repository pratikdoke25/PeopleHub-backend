import { Injectable } from '@nestjs/common';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { isUniqueViolation } from '../../database';
import type { AuthUser } from '../auth/auth.types';
import type { CreateOrganizationDto, UpdateOrganizationDto } from './dto/organization.dto';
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

@Injectable()
export class OrganizationService {
  constructor(private readonly organizations: OrganizationRepository) {}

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

  public async createOrganization(
    actor: AuthUser,
    input: CreateOrganizationDto,
  ): Promise<Organization> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can create organizations');
    }

    const slug = input.slug?.trim().toLowerCase() || slugify(input.name);
    if (!slug) {
      // e.g. a name written entirely in non-Latin characters or punctuation
      throw new BadRequestError('Could not generate a slug from the name; please provide a slug');
    }
    if (await this.organizations.findBySlug(slug)) {
      throw slugTaken(slug);
    }

    try {
      return await this.organizations.create({ name: input.name.trim(), slug });
    } catch (error) {
      // Another request created an organization with this slug after the check above.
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
