import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../../../common/errors/app-error';

// Any 8-4-4-4-12 hex id, as PostgreSQL accepts (stricter UUID checks would reject some of those).
const organizationId = z.guid();

/**
 * Resolves the tenant context for the request (use after `JwtAuthGuard`).
 * - For `org_admin` and `user`: strictly extracts `organizationId` from `req.user`.
 * - For `super_admin`: if `organizationId` query param or `x-organization-id` header is passed,
 *   scopes to that organization (400 if it isn't a UUID); otherwise uses their own, if any.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }

    if (req.user.role === 'super_admin') {
      const requested = req.headers['x-organization-id'] || req.query.organizationId;
      if (requested) {
        if (!organizationId.safeParse(requested).success) {
          throw new BadRequestError('Invalid organization ID format');
        }
        req.tenantId = requested as string;
      } else if (req.user.organizationId) {
        req.tenantId = req.user.organizationId;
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
