import { Injectable } from '@nestjs/common';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { AuthUser } from '../auth/auth.types';
import type { Organization } from './entities/organization.entity';
import { OrganizationRepository } from './organization.repository';
import type { CreateOrganizationInput, UpdateOrganizationInput } from './organization.types';

const orgNotFound = (id: string) => new NotFoundError(`Organization with id '${id}' not found`);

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

  public async getAllOrganizations(actor: AuthUser): Promise<Organization[]> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can view all organizations');
    }
    return this.organizations.findAll();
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
    input: CreateOrganizationInput,
  ): Promise<Organization> {
    if (actor.role !== 'super_admin') {
      throw new ForbiddenError('Only super administrators can create organizations');
    }

    const slug = input.slug?.trim().toLowerCase() || slugify(input.name);
    const existing = await this.organizations.findBySlug(slug);
    if (existing) {
      throw new ConflictError(`Organization with slug '${slug}' already exists`);
    }

    return this.organizations.create({
      name: input.name.trim(),
      slug,
    });
  }

  public async updateOrganization(
    actor: AuthUser,
    id: string,
    input: UpdateOrganizationInput,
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
        throw new ConflictError(`Organization with slug '${slug}' already exists`);
      }
    }

    const updated = await this.organizations.update(id, {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(slug !== undefined && { slug }),
    });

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
