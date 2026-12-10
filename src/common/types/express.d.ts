import type { AuthUser } from '../../modules/auth/auth.types';

declare global {
  namespace Express {
    interface Request {
      /** Set by `JwtAuthGuard` once the access token is verified. */
      user?: AuthUser;
      /** Set by `TenantGuard` for tenant-scoped operations. */
      tenantId?: string;
      /** Correlation request ID set by `requestIdMiddleware`. */
      requestId?: string;
    }
  }
}

export {};
