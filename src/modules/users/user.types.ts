export const USER_ROLES = ['super_admin', 'org_admin', 'admin', 'user', 'manager'] as const;
export type UserRole = (typeof USER_ROLES)[number];
