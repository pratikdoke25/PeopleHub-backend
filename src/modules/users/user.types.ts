export const USER_ROLES = ['super_admin', 'org_admin', 'admin', 'user', 'manager'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  organizationId?: string | null;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: UserRole;
  organizationId?: string | null;
}
