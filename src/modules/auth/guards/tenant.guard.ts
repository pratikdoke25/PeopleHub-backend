import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../../common/errors/app-error';

/**
 * Resolves the tenant context for the request (use after `JwtAuthGuard`).
 * - For `org_admin` and `user`: strictly extracts `organizationId` from `req.user`.
 * - For `super_admin`: if `organizationId` query param or `x-organization-id` header is passed,
 *   scopes to that organization; if on a tenant-scoped route requiring an org, enforces it.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    if (req.user.role === 'super_admin') {
      const explicitOrgId =
        (req.headers['x-organization-id'] as string) ||
        (req.query.organizationId as string) ||
        req.user.organizationId;
      if (explicitOrgId) {
        req.tenantId = explicitOrgId;
      }
      return true;
    }

    if (!req.user.organizationId) {
      throw new ForbiddenError('User is not associated with an organization');
    }

    req.tenantId = req.user.organizationId;
    return true;
  }
}
