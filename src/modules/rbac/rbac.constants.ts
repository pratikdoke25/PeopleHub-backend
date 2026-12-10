import type { RoleScope } from './entities/role.entity';

export const APP_MODULES = [
  'organization',
  'departments',
  'employees',
  'documents',
  'attendance',
  'leaves',
  'payroll',
  'reports',
  'users',
  'roles',
  'notifications',
] as const;

export type AppModuleName = (typeof APP_MODULES)[number];

export const MODULE_ACTIONS = ['view', 'create', 'edit', 'delete'] as const;
export type ModuleAction = (typeof MODULE_ACTIONS)[number];

export interface ModuleGrantInput {
  module: AppModuleName;
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface DefaultRoleDefinition {
  code: 'super-admin' | 'hr-admin' | 'manager' | 'employee';
  name: string;
  scope: RoleScope;
  isProtected: boolean;
  grants: ModuleGrantInput[];
}

const full = (module: AppModuleName): ModuleGrantInput => ({
  module,
  canView: true,
  canCreate: true,
  canEdit: true,
  canDelete: true,
});

const grant = (
  module: AppModuleName,
  flags: Partial<Omit<ModuleGrantInput, 'module'>>,
): ModuleGrantInput => ({
  module,
  canView: Boolean(flags.canView),
  canCreate: Boolean(flags.canCreate),
  canEdit: Boolean(flags.canEdit),
  canDelete: Boolean(flags.canDelete),
});

export const DEFAULT_ROLE_DEFINITIONS: readonly DefaultRoleDefinition[] = [
  {
    code: 'super-admin',
    name: 'Super Admin',
    scope: 'organization',
    isProtected: true,
    grants: APP_MODULES.map(full),
  },
  {
    code: 'hr-admin',
    name: 'HR/Admin',
    scope: 'organization',
    isProtected: false,
    grants: [
      grant('organization', { canView: true, canEdit: true }),
      full('departments'),
      full('employees'),
      full('documents'),
      full('attendance'),
      full('leaves'),
      grant('payroll', {}),
      grant('reports', { canView: true }),
      full('users'),
      grant('roles', { canView: true }),
      grant('notifications', { canView: true, canEdit: true }),
    ],
  },
  {
    code: 'manager',
    name: 'Manager',
    scope: 'team',
    isProtected: false,
    grants: [
      grant('organization', { canView: true }),
      grant('departments', { canView: true }),
      grant('employees', { canView: true }),
      grant('documents', {}),
      grant('attendance', { canView: true }),
      grant('leaves', { canView: true, canCreate: true, canEdit: true }),
      grant('payroll', { canView: true }),
      grant('reports', { canView: true }),
      grant('users', {}),
      grant('roles', {}),
      grant('notifications', { canView: true, canEdit: true }),
    ],
  },
  {
    code: 'employee',
    name: 'Employee',
    scope: 'self',
    isProtected: false,
    grants: [
      grant('organization', { canView: true }),
      grant('departments', { canView: true }),
      grant('employees', { canView: true, canEdit: true }),
      grant('documents', { canView: true }),
      grant('attendance', { canView: true, canCreate: true }),
      grant('leaves', { canView: true, canCreate: true }),
      grant('payroll', { canView: true }),
      grant('reports', {}),
      grant('users', {}),
      grant('roles', {}),
      grant('notifications', { canView: true, canEdit: true }),
    ],
  },
];

export const BUILTIN_ROLE_CODES = new Set<string>(
  DEFAULT_ROLE_DEFINITIONS.map((r) => r.code),
);

export const PERMISSION_CATALOGUE = APP_MODULES.map((module) => ({
  module,
  actions: [...MODULE_ACTIONS],
}));
