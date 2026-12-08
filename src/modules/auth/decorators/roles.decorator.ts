import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../users/user.types';

export const ROLES_KEY = 'roles';

/** Roles allowed to call the route; enforced by `RolesGuard`. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
