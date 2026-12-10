import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/app-error';
import { AuditService } from '../../common/services/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { User } from '../users/entities/user.entity';
import type { PermissionOverride } from './entities/permission-override.entity';
import type { Role } from './entities/role.entity';
import type {
  CreateRoleDto,
  ReplacePermissionOverridesDto,
  UpdateRoleDto,
} from './dto/rbac.dto';
import { PermissionService } from './permission.service';
import { BUILTIN_ROLE_CODES, PERMISSION_CATALOGUE } from './rbac.constants';
import { RbacRepository } from './rbac.repository';

@Injectable()
export class RbacService {
  constructor(
    private readonly rbac: RbacRepository,
    private readonly permissions: PermissionService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  public getCatalogue() {
    return PERMISSION_CATALOGUE;
  }

  public async listRoles(actor: AuthUser, tenantId?: string): Promise<Role[]> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    await this.rbac.ensureOrganizationDefaultRoles(ctx.organizationId);
    return this.rbac.findRolesByOrganization(ctx.organizationId);
  }

  public async getRole(actor: AuthUser, id: string, tenantId?: string): Promise<Role> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    const role = await this.rbac.findRoleById(
      id,
      ctx.isSuperAdmin && !ctx.organizationId ? undefined : (ctx.organizationId ?? undefined),
    );
    if (!role) {
      throw new NotFoundError(`Role with id '${id}' not found`);
    }
    return role;
  }

  public async createRole(
    actor: AuthUser,
    input: CreateRoleDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Role> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.organizationId) {
      throw new ForbiddenError('Organization context is required');
    }
    if (!ctx.isProtectedAdmin) {
      throw new ForbiddenError('Only Super Admin can create roles');
    }

    await this.rbac.ensureOrganizationDefaultRoles(ctx.organizationId);

    if (await this.rbac.findRoleByCode(ctx.organizationId, input.code)) {
      throw new ConflictError(`Role with code '${input.code}' already exists`);
    }
    if (await this.rbac.findRoleByLowerName(ctx.organizationId, input.name)) {
      throw new ConflictError(`Role with name '${input.name}' already exists`);
    }

    const created = await this.rbac.createRoleWithGrants({
      organizationId: ctx.organizationId,
      name: input.name,
      code: input.code,
      scope: input.scope,
      isProtected: false,
      grants: input.grants,
    });

    await this.audit.record({
      organizationId: ctx.organizationId,
      actorId: actor.id,
      action: 'role.created',
      targetType: 'role',
      targetId: created.id,
      details: { code: created.code, scope: created.scope },
      requestId,
    });

    return created;
  }

  public async updateRole(
    actor: AuthUser,
    id: string,
    input: UpdateRoleDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<Role> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.isProtectedAdmin) {
      throw new ForbiddenError('Only Super Admin can update roles');
    }

    const existing = await this.getRole(actor, id, tenantId);
    if (existing.isProtected) {
      throw new ForbiddenError('Protected Super Admin role cannot be modified');
    }

    if (input.name !== undefined && input.name.toLowerCase() !== existing.name.toLowerCase()) {
      const conflict = await this.rbac.findRoleByLowerName(existing.organizationId, input.name);
      if (conflict && conflict.id !== existing.id) {
        throw new ConflictError(`Role with name '${input.name}' already exists`);
      }
    }

    const updated = await this.rbac.updateRoleWithGrants(id, input);
    if (!updated) {
      throw new NotFoundError(`Role with id '${id}' not found`);
    }

    await this.audit.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'role.updated',
      targetType: 'role',
      targetId: updated.id,
      details: { name: updated.name, scope: updated.scope },
      requestId,
    });

    return updated;
  }

  public async deleteRole(
    actor: AuthUser,
    id: string,
    tenantId?: string,
    requestId?: string,
  ): Promise<void> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.isProtectedAdmin) {
      throw new ForbiddenError('Only Super Admin can delete roles');
    }

    const existing = await this.getRole(actor, id, tenantId);
    if (existing.isProtected || BUILTIN_ROLE_CODES.has(existing.code)) {
      throw new ConflictError('Built-in or protected roles cannot be deleted');
    }

    const assignedCount = await this.rbac.countUsersWithRole(existing.id);
    if (assignedCount > 0) {
      throw new ConflictError('Cannot delete a role that is still assigned to users');
    }

    await this.rbac.deleteRole(existing.id);

    await this.audit.record({
      organizationId: existing.organizationId,
      actorId: actor.id,
      action: 'role.deleted',
      targetType: 'role',
      targetId: existing.id,
      details: { code: existing.code },
      requestId,
    });
  }

  public async getUserOverrides(
    actor: AuthUser,
    targetUserId: string,
    tenantId?: string,
  ): Promise<PermissionOverride[]> {
    const target = await this.resolveTargetUser(actor, targetUserId, tenantId);
    return this.rbac.findOverridesForUser(target.id);
  }

  public async replaceUserOverrides(
    actor: AuthUser,
    targetUserId: string,
    input: ReplacePermissionOverridesDto,
    tenantId?: string,
    requestId?: string,
  ): Promise<PermissionOverride[]> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    if (!ctx.isProtectedAdmin) {
      throw new ForbiddenError('Only Super Admin can manage permission overrides');
    }

    const target = await this.resolveTargetUser(actor, targetUserId, tenantId);
    if (target.role === 'super_admin' || target.isSuperuser || target.rbacRole?.isProtected) {
      throw new ForbiddenError('Protected admin accounts cannot receive permission overrides');
    }

    const seen = new Set<string>();
    for (const item of input.overrides) {
      if (seen.has(item.module)) {
        throw new BadRequestError(`Duplicate module '${item.module}' in permission overrides`);
      }
      seen.add(item.module);
    }

    const saved = await this.rbac.replaceUserOverrides(target.id, input.overrides);

    if (target.organizationId) {
      await this.audit.record({
        organizationId: target.organizationId,
        actorId: actor.id,
        action: 'user.permission_overrides_replaced',
        targetType: 'user',
        targetId: target.id,
        details: { modules: input.overrides.map((o) => o.module) },
        requestId,
      });
    }

    return saved;
  }

  private async resolveTargetUser(
    actor: AuthUser,
    targetUserId: string,
    tenantId?: string,
  ): Promise<User> {
    const ctx = await this.permissions.resolveActorContext(actor, tenantId);
    const target = await this.dataSource.getRepository(User).findOne({
      where: { id: targetUserId },
      relations: { rbacRole: true },
    });
    if (!target) {
      throw new NotFoundError(`User with id '${targetUserId}' not found`);
    }
    if (!ctx.isSuperAdmin && target.organizationId !== ctx.organizationId) {
      throw new NotFoundError(`User with id '${targetUserId}' not found`);
    }
    if (ctx.isSuperAdmin && ctx.organizationId && target.organizationId !== ctx.organizationId) {
      throw new NotFoundError(`User with id '${targetUserId}' not found`);
    }
    return target;
  }
}
