import { Injectable } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { ForbiddenError, UnauthorizedError } from '../../common/errors/app-error';
import type { AuthUser } from '../auth/auth.types';
import { AuthSession } from '../auth/entities/auth-session.entity';
import { Employee } from '../employees/entities/employee.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { User } from '../users/entities/user.entity';
import type { RoleScope } from './entities/role.entity';
import {
  DEFAULT_ROLE_DEFINITIONS,
  type AppModuleName,
  type ModuleAction,
} from './rbac.constants';
import { mapLegacyRoleToCode, RbacRepository } from './rbac.repository';

export interface ResolvedActorContext {
  user: User;
  organizationId: string | null;
  roleCode: string;
  scope: RoleScope;
  isSuperAdmin: boolean;
  isProtectedAdmin: boolean;
  employee: Employee | null;
}

const ACTION_FIELD: Record<ModuleAction, 'canView' | 'canCreate' | 'canEdit' | 'canDelete'> = {
  view: 'canView',
  create: 'canCreate',
  edit: 'canEdit',
  delete: 'canDelete',
};

@Injectable()
export class PermissionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rbac: RbacRepository,
  ) {}

  /**
   * Verifies current DB state of the authenticated user (active user, active org, tokenVersion,
   * and session revocation if `sid` is present).
   */
  public async verifyLiveAuthUser(actor: AuthUser): Promise<User> {
    const user = await this.dataSource.getRepository(User).findOne({
      where: { id: actor.id },
      relations: { rbacRole: { grants: true } },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedError('User account is inactive or no longer exists');
    }

    if (actor.tokenVersion !== undefined && user.tokenVersion !== actor.tokenVersion) {
      throw new UnauthorizedError('Session is no longer valid');
    }

    if (actor.sessionId) {
      const session = await this.dataSource.getRepository(AuthSession).findOne({
        where: { id: actor.sessionId, userId: user.id },
      });
      if (
        !session ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now()
      ) {
        throw new UnauthorizedError('Session has been revoked or expired');
      }
    }

    if (user.organizationId && user.role !== 'super_admin') {
      const org = await this.dataSource.getRepository(Organization).findOne({
        where: { id: user.organizationId },
      });
      if (!org || !org.isActive) {
        throw new ForbiddenError('Organization is inactive');
      }
    }

    return user;
  }

  public async hasModulePermission(
    actor: AuthUser,
    module: AppModuleName,
    action: ModuleAction,
  ): Promise<boolean> {
    const user = await this.verifyLiveAuthUser(actor);

    if (user.role === 'super_admin' || user.isSuperuser || user.rbacRole?.isProtected) {
      return true;
    }

    const field = ACTION_FIELD[action];
    const override = await this.rbac.findOverrideForUserModule(user.id, module);
    if (override) {
      return override[field];
    }

    if (user.rbacRole?.grants) {
      const grant = user.rbacRole.grants.find((g) => g.module === module);
      return grant ? grant[field] : false;
    }

    const mappedCode = mapLegacyRoleToCode(user.role, user.isSuperuser);
    if (mappedCode === 'super-admin') return true;
    const def = DEFAULT_ROLE_DEFINITIONS.find((d) => d.code === mappedCode);
    const defGrant = def?.grants.find((g) => g.module === module);
    return defGrant ? defGrant[field] : false;
  }

  public async requireModulePermission(
    actor: AuthUser,
    module: AppModuleName,
    action: ModuleAction,
  ): Promise<void> {
    const allowed = await this.hasModulePermission(actor, module, action);
    if (!allowed) {
      throw new ForbiddenError('You do not have permission to perform this action');
    }
  }

  public async resolveActorContext(
    actor: AuthUser,
    requestedTenantId?: string,
  ): Promise<ResolvedActorContext> {
    const user = await this.verifyLiveAuthUser(actor);
    const isSuperAdmin = user.role === 'super_admin';
    const organizationId = isSuperAdmin
      ? (requestedTenantId ?? user.organizationId ?? null)
      : (user.organizationId ?? null);

    const roleCode = user.rbacRole?.code ?? mapLegacyRoleToCode(user.role, user.isSuperuser);
    const isProtectedAdmin =
      isSuperAdmin || user.isSuperuser || Boolean(user.rbacRole?.isProtected);

    let scope: RoleScope = 'self';
    if (isProtectedAdmin) {
      scope = 'organization';
    } else if (user.rbacRole) {
      scope = user.rbacRole.scope;
    } else {
      const def = DEFAULT_ROLE_DEFINITIONS.find((d) => d.code === roleCode);
      scope = def?.scope ?? 'self';
    }

    const employee = organizationId
      ? await this.dataSource.getRepository(Employee).findOne({
          where: { userId: user.id, organizationId, archivedAt: IsNull() },
        })
      : null;

    return {
      user,
      organizationId,
      roleCode,
      scope,
      isSuperAdmin,
      isProtectedAdmin,
      employee,
    };
  }
}
