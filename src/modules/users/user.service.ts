import { Injectable } from '@nestjs/common';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { ListOptions, Page } from '../../common/pagination/pagination';
import { hashPassword } from '../../common/utils/password';
import { isForeignKeyViolation, isUniqueViolation } from '../../database';
import type { AuthUser } from '../auth/auth.types';
import type { User } from './entities/user.entity';
import { UserRepository } from './user.repository';
import type { CreateUserDto, UpdateUserDto } from './dto/user.dto';

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

const emailTaken = (email: string) =>
  new ConflictError(`User with email '${email}' already exists`);

const userNotFound = (id: string) => new NotFoundError(`User with id '${id}' not found`);

const orgNotFound = (id: string) => new NotFoundError(`Organization with id '${id}' not found`);

/** User business rules. Returns entities; controllers render them with `user.view.ts`. */
@Injectable()
export class UserService {
  constructor(private readonly users: UserRepository) {}

  public getAllUsers(
    actor?: AuthUser,
    explicitTenantId?: string,
    list: ListOptions = {},
  ): Promise<Page<User>> {
    if (!actor || actor.role === 'super_admin') {
      return this.users.findPage(explicitTenantId, list);
    }
    return this.users.findPage(actor.organizationId ?? undefined, list);
  }

  public async getUserById(id: string, actor?: AuthUser): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) {
      throw userNotFound(id);
    }
    if (actor) {
      const isSuperAdmin = actor.role === 'super_admin';
      const isSameOrg = actor.organizationId && user.organizationId === actor.organizationId;
      const isSelf = actor.id === id;

      if (!isSuperAdmin && !isSameOrg && !isSelf) {
        throw userNotFound(id);
      }
    }
    return user;
  }

  public async createUser(input: CreateUserDto, actor?: AuthUser): Promise<User> {
    const email = normalizeEmail(input.email);

    if (await this.users.findByEmail(email)) {
      throw emailTaken(email);
    }

    let organizationId: string | null = input.organizationId ?? null;

    if (actor) {
      const isSuperAdmin = actor.role === 'super_admin';
      const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';

      if (!isSuperAdmin && !isOrgAdmin) {
        throw new ForbiddenError('Only administrators can create users');
      }

      if (isOrgAdmin) {
        if (input.role === 'super_admin') {
          throw new ForbiddenError('Organization admins cannot assign super_admin role');
        }
        organizationId = actor.organizationId ?? null;
      }
    }

    try {
      return await this.users.create({
        name: input.name,
        email,
        passwordHash: await hashPassword(input.password),
        role: input.role ?? 'user',
        organizationId,
      });
    } catch (error) {
      // Another request registered the same email between the check above and the insert.
      if (isUniqueViolation(error)) throw emailTaken(email);
      if (isForeignKeyViolation(error) && organizationId) throw orgNotFound(organizationId);
      throw error;
    }
  }

  /** Users may update their own profile; admins may update within their org; super admins can update anyone. */
  public async updateUser(actor: AuthUser, id: string, input: UpdateUserDto): Promise<User> {
    const isSuperAdmin = actor.role === 'super_admin';
    const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';
    const isSelf = actor.id === id;

    if (!isSuperAdmin && !isOrgAdmin && !isSelf) {
      throw new ForbiddenError('You can only update your own profile');
    }
    if (!isSuperAdmin && !isOrgAdmin && input.role !== undefined) {
      throw new ForbiddenError('Only admins can change user roles');
    }
    if (isOrgAdmin && input.role === 'super_admin') {
      throw new ForbiddenError('Organization admins cannot grant super_admin role');
    }

    const existing = await this.users.findById(id);
    if (!existing) {
      throw userNotFound(id);
    }

    if (isOrgAdmin && existing.organizationId !== actor.organizationId) {
      throw userNotFound(id);
    }

    const email = input.email !== undefined ? normalizeEmail(input.email) : undefined;
    if (email && email !== existing.email && (await this.users.findByEmail(email))) {
      throw emailTaken(email);
    }

    try {
      const updated = await this.users.update(id, {
        ...(input.name !== undefined && { name: input.name }),
        ...(email !== undefined && { email }),
        ...(input.role !== undefined && { role: input.role }),
        ...(isSuperAdmin &&
          input.organizationId !== undefined && { organizationId: input.organizationId }),
      });
      if (!updated) {
        throw userNotFound(id);
      }
      return updated;
    } catch (error) {
      if (isUniqueViolation(error) && email) throw emailTaken(email);
      if (isForeignKeyViolation(error) && input.organizationId) {
        throw orgNotFound(input.organizationId);
      }
      throw error;
    }
  }

  public async deleteUser(id: string, actor?: AuthUser): Promise<void> {
    if (actor) {
      const isSuperAdmin = actor.role === 'super_admin';
      const isOrgAdmin = actor.role === 'org_admin' || actor.role === 'admin';

      if (!isSuperAdmin && !isOrgAdmin) {
        throw new ForbiddenError('Only administrators can delete users');
      }

      const existing = await this.users.findById(id);
      if (!existing) {
        throw userNotFound(id);
      }

      if (isOrgAdmin && existing.organizationId !== actor.organizationId) {
        throw userNotFound(id);
      }
    }

    const deleted = await this.users.delete(id);
    if (!deleted) {
      throw userNotFound(id);
    }
  }
}
