import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../../common/errors/app-error';
import type { UserRole } from '../../users/user.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Requires the authenticated user to have one of the roles given with `@Roles(...)` (use after
 * `JwtAuthGuard`). `super_admin` is always allowed, and `admin` and `org_admin` count as each other.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const roles =
      this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const req = context.switchToHttp().getRequest<Request>();

    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    const userRole = req.user.role;
    const isAllowed =
      userRole === 'super_admin' ||
      roles.includes(userRole) ||
      (roles.includes('admin') && userRole === 'org_admin') ||
      (roles.includes('org_admin') && userRole === 'admin');

    if (!isAllowed) {
      throw new ForbiddenError('You do not have permission to perform this action');
    }
    return true;
  }
}
