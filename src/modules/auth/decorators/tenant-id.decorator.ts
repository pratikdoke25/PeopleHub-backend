import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Returns the active tenant id (if any) resolved from user context or explicit super-admin header. */
export const getTenantId = (req: Request): string | undefined =>
  req.tenantId ?? req.user?.organizationId ?? undefined;

/** The active tenant id resolved by `TenantGuard` (see `getTenantId`). */
export const TenantId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | undefined =>
    getTenantId(context.switchToHttp().getRequest<Request>()),
);
