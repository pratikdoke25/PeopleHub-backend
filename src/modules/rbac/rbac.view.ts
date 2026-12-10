import type { PermissionOverride } from './entities/permission-override.entity';
import type { RoleGrant } from './entities/role-grant.entity';
import type { Role } from './entities/role.entity';

export interface RoleGrantView {
  module: string;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface RoleView {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  scope: string;
  isProtected: boolean;
  grants: RoleGrantView[];
  createdAt: string;
  updatedAt: string;
}

export const roleGrantView = (g: RoleGrant | PermissionOverride): RoleGrantView => ({
  module: g.module,
  canView: g.canView,
  canCreate: g.canCreate,
  canEdit: g.canEdit,
  canDelete: g.canDelete,
});

export const roleView = (role: Role): RoleView => ({
  id: role.id,
  organizationId: role.organizationId,
  name: role.name,
  code: role.code,
  scope: role.scope,
  isProtected: role.isProtected,
  grants: (role.grants ?? []).map(roleGrantView),
  createdAt: role.createdAt.toISOString(),
  updatedAt: role.updatedAt.toISOString(),
});
