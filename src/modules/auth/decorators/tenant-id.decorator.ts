import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * The active tenant id resolved by `TenantGuard` (the user's organization, or the one a super admin
 * selected), if any.
 */
export const TenantId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined => {
    const req = context.switchToHttp().getRequest<Request>();
    return req.tenantId ?? req.user?.organizationId ?? undefined;
  },
);
