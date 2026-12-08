import type { AuthUser } from '../../modules/auth/auth.types';

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware once the access token is verified. */
      user?: AuthUser;
      /** Set by the `requireTenant` middleware for tenant-scoped operations. */
      tenantId?: string;
    }
  }
}

export {};
