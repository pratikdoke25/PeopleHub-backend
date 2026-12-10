import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, type Repository } from 'typeorm';
import type { UserRole } from '../users/user.types';
import { User } from '../users/entities/user.entity';
import { PermissionOverride } from './entities/permission-override.entity';
import { RoleGrant } from './entities/role-grant.entity';
import { Role, type RoleScope } from './entities/role.entity';
import { DEFAULT_ROLE_DEFINITIONS, type ModuleGrantInput } from './rbac.constants';

export const mapLegacyRoleToCode = (
  role: UserRole,
  isSuperuser = false,
): 'super-admin' | 'hr-admin' | 'manager' | 'employee' => {
  if (isSuperuser || role === 'super_admin') return 'super-admin';
  if (role === 'org_admin' || role === 'admin') return 'hr-admin';
  if (role === 'manager') return 'manager';
  return 'employee';
};

export const mapRoleCodeToLegacyRole = (code: string): UserRole => {
  if (code === 'super-admin') return 'org_admin';
  if (code === 'hr-admin') return 'org_admin';
  if (code === 'manager') return 'manager';
  return 'user';
};

@Injectable()
export class RbacRepository {
  constructor(private readonly dataSource: DataSource) {}

  private roleRepo(manager?: EntityManager): Repository<Role> {
    return (manager ?? this.dataSource.manager).getRepository(Role);
  }

  private grantRepo(manager?: EntityManager): Repository<RoleGrant> {
    return (manager ?? this.dataSource.manager).getRepository(RoleGrant);
  }

  private overrideRepo(manager?: EntityManager): Repository<PermissionOverride> {
    return (manager ?? this.dataSource.manager).getRepository(PermissionOverride);
  }

  public async findRolesByOrganization(organizationId: string): Promise<Role[]> {
    return this.roleRepo().find({
      where: { organizationId },
      relations: { grants: true },
      order: { createdAt: 'ASC', name: 'ASC' },
    });
  }

  public async findRoleById(id: string, organizationId?: string): Promise<Role | null> {
    return this.roleRepo().findOne({
      where: organizationId ? { id, organizationId } : { id },
      relations: { grants: true },
    });
  }

  public async findRoleByCode(
    organizationId: string,
    code: string,
    manager?: EntityManager,
  ): Promise<Role | null> {
    return this.roleRepo(manager).findOne({
      where: { organizationId, code },
      relations: { grants: true },
    });
  }

  public async findRoleByLowerName(
    organizationId: string,
    name: string,
  ): Promise<Role | null> {
    return this.roleRepo()
      .createQueryBuilder('r')
      .where('r.organization_id = :organizationId', { organizationId })
      .andWhere('lower(r.name) = lower(:name)', { name })
      .getOne();
  }

  public async countUsersWithRole(roleId: string): Promise<number> {
    return this.dataSource.getRepository(User).count({ where: { roleId } });
  }

  public async createRoleWithGrants(
    data: {
      organizationId: string;
      name: string;
      code: string;
      scope: RoleScope;
      isProtected?: boolean;
      grants: ModuleGrantInput[];
    },
    manager?: EntityManager,
  ): Promise<Role> {
    const run = async (em: EntityManager): Promise<Role> => {
      const roles = this.roleRepo(em);
      const grants = this.grantRepo(em);
      const role = await roles.save(
        roles.create({
          organizationId: data.organizationId,
          name: data.name,
          code: data.code,
          scope: data.scope,
          isProtected: Boolean(data.isProtected),
        }),
      );
      if (data.grants.length > 0) {
        await grants.save(
          data.grants.map((g) =>
            grants.create({
              roleId: role.id,
              module: g.module,
              canView: g.canView,
              canCreate: g.canCreate,
              canEdit: g.canEdit,
              canDelete: g.canDelete,
            }),
          ),
        );
      }
      return (await roles.findOne({ where: { id: role.id }, relations: { grants: true } }))!;
    };

    return manager ? run(manager) : this.dataSource.transaction(run);
  }

  public async updateRoleWithGrants(
    id: string,
    changes: { name?: string; scope?: RoleScope; grants?: ModuleGrantInput[] },
  ): Promise<Role | null> {
    return this.dataSource.transaction(async (em) => {
      const roles = this.roleRepo(em);
      const grants = this.grantRepo(em);
      const existing = await roles.findOne({ where: { id } });
      if (!existing) return null;

      if (changes.name !== undefined || changes.scope !== undefined) {
        await roles.update(
          { id },
          {
            ...(changes.name !== undefined && { name: changes.name }),
            ...(changes.scope !== undefined && { scope: changes.scope }),
          },
        );
      }

      if (changes.grants !== undefined) {
        await grants.delete({ roleId: id });
        if (changes.grants.length > 0) {
          await grants.save(
            changes.grants.map((g) =>
              grants.create({
                roleId: id,
                module: g.module,
                canView: g.canView,
                canCreate: g.canCreate,
                canEdit: g.canEdit,
                canDelete: g.canDelete,
              }),
            ),
          );
        }
      }

      return roles.findOne({ where: { id }, relations: { grants: true } });
    });
  }

  public async deleteRole(id: string): Promise<boolean> {
    const { affected } = await this.roleRepo().delete({ id });
    return Boolean(affected);
  }

  public async findOverridesForUser(userId: string): Promise<PermissionOverride[]> {
    return this.overrideRepo().find({
      where: { userId },
      order: { module: 'ASC' },
    });
  }

  public async findOverrideForUserModule(
    userId: string,
    module: string,
  ): Promise<PermissionOverride | null> {
    return this.overrideRepo().findOne({ where: { userId, module } });
  }

  public async replaceUserOverrides(
    userId: string,
    overrides: ModuleGrantInput[],
  ): Promise<PermissionOverride[]> {
    return this.dataSource.transaction(async (em) => {
      const repo = this.overrideRepo(em);
      await repo.delete({ userId });
      if (overrides.length === 0) return [];
      return repo.save(
        overrides.map((o) =>
          repo.create({
            userId,
            module: o.module,
            canView: o.canView,
            canCreate: o.canCreate,
            canEdit: o.canEdit,
            canDelete: o.canDelete,
          }),
        ),
      );
    });
  }

  /**
   * Ensures the 4 built-in roles exist for `organizationId`. Idempotent.
   */
  public async ensureOrganizationDefaultRoles(
    organizationId: string,
    manager?: EntityManager,
  ): Promise<Role[]> {
    const run = async (em: EntityManager): Promise<Role[]> => {
      const existing = await this.roleRepo(em).find({
        where: { organizationId },
        relations: { grants: true },
      });
      const existingByCode = new Map(existing.map((r) => [r.code, r]));
      const result: Role[] = [...existing];

      for (const def of DEFAULT_ROLE_DEFINITIONS) {
        if (!existingByCode.has(def.code)) {
          const created = await this.createRoleWithGrants(
            {
              organizationId,
              name: def.name,
              code: def.code,
              scope: def.scope,
              isProtected: def.isProtected,
              grants: def.grants,
            },
            em,
          );
          result.push(created);
        }
      }
      return result;
    };

    return manager ? run(manager) : this.dataSource.transaction(run);
  }
}
