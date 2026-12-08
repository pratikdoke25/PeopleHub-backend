import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'crypto';
import type { Request } from 'express';
import { describe, it, expect } from 'vitest';
import { AppError } from '../../src/common/errors/app-error';
import { env } from '../../src/config/env';
import { Roles } from '../../src/modules/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../src/modules/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../src/modules/auth/guards/roles.guard';
import { TenantGuard } from '../../src/modules/auth/guards/tenant.guard';
import { TokenService } from '../../src/modules/auth/token.service';
import type { UserRole } from '../../src/modules/users/user.types';

const tokenService = new TokenService(env);
const authenticate = new JwtAuthGuard(tokenService);
const requireTenant = new TenantGuard();
/** A RolesGuard for a route decorated with `@Roles(...roles)`. */
const authorize = (...roles: UserRole[]) => {
  const handler = () => undefined;
  Roles(...roles)(handler);
  return { guard: new RolesGuard(new Reflector()), handler };
};

const makeReq = (authorization?: string, user?: Request['user']) =>
  ({ headers: authorization ? { authorization } : {}, user, query: {} }) as unknown as Request;

/** Runs a guard and returns the error it rejected the request with, if any. */
const run = (
  guardOrRoles: CanActivate | ReturnType<typeof authorize>,
  req: Request,
): AppError | undefined => {
  const { guard, handler } =
    'guard' in guardOrRoles ? guardOrRoles : { guard: guardOrRoles, handler: () => undefined };
  const context = {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
  try {
    expect(guard.canActivate(context)).toBe(true);
    return undefined;
  } catch (error) {
    return error as AppError;
  }
};

describe('Auth Guards Unit Tests', () => {
  describe('JwtAuthGuard (authenticate)', () => {
    it('should set req.user and allow the request for a valid Bearer token', () => {
      const user = { id: randomUUID(), role: 'user' as const, organizationId: null };
      const req = makeReq(`Bearer ${tokenService.signAccessToken(user)}`);

      const error = run(authenticate, req);

      expect(error).toBeUndefined();
      expect(req.user).toEqual(user);
    });

    it('should return 401 when the header is missing', () => {
      const error = run(authenticate, makeReq());

      expect(error?.statusCode).toBe(401);
      expect(error?.message).toBe('Authentication required');
    });

    it.each(['Basic abc', 'Bearer', 'Bearer a b', 'abc'])(
      'should return 401 for a malformed header (%s)',
      (header) => {
        const error = run(authenticate, makeReq(header));

        expect(error?.statusCode).toBe(401);
      },
    );

    it('should return 401 for an invalid token', () => {
      const req = makeReq('Bearer invalid.token.value');

      const error = run(authenticate, req);

      expect(error?.statusCode).toBe(401);
      expect(req.user).toBeUndefined();
    });
  });

  describe('RolesGuard (authorize)', () => {
    it('should allow a user with a permitted role', () => {
      const error = run(
        authorize('admin', 'manager'),
        makeReq(undefined, { id: 'x', role: 'manager', organizationId: null }),
      );

      expect(error).toBeUndefined();
    });

    it('should always allow super_admin', () => {
      const error = run(
        authorize('admin'),
        makeReq(undefined, { id: 'x', role: 'super_admin', organizationId: null }),
      );

      expect(error).toBeUndefined();
    });

    it('should allow org_admin when admin is required', () => {
      const error = run(
        authorize('admin'),
        makeReq(undefined, { id: 'x', role: 'org_admin', organizationId: 'org-1' }),
      );

      expect(error).toBeUndefined();
    });

    it('should return 403 for a user without a permitted role', () => {
      const error = run(
        authorize('admin'),
        makeReq(undefined, { id: 'x', role: 'user', organizationId: null }),
      );

      expect(error?.statusCode).toBe(403);
    });

    it('should return 401 when there is no authenticated user', () => {
      const error = run(authorize('admin'), makeReq());

      expect(error?.statusCode).toBe(401);
    });
  });

  describe('TenantGuard (requireTenant)', () => {
    it('should set req.tenantId from req.user.organizationId for tenant users', () => {
      const req = makeReq(undefined, { id: 'u1', role: 'user', organizationId: 'org-123' });
      const error = run(requireTenant, req);

      expect(error).toBeUndefined();
      expect(req.tenantId).toBe('org-123');
    });

    it('should return 403 when a non-super_admin user has no organization', () => {
      const req = makeReq(undefined, { id: 'u1', role: 'user', organizationId: null });
      const error = run(requireTenant, req);

      expect(error?.statusCode).toBe(403);
      expect(error?.message).toContain('not associated with an organization');
    });

    it('should allow super_admin without organizationId', () => {
      const req = makeReq(undefined, { id: 'sa', role: 'super_admin', organizationId: null });
      const error = run(requireTenant, req);

      expect(error).toBeUndefined();
      expect(req.tenantId).toBeUndefined();
    });

    it('should extract tenantId from header for super_admin', () => {
      const orgId = randomUUID();
      const req = {
        headers: { 'x-organization-id': orgId },
        user: { id: 'sa', role: 'super_admin', organizationId: null },
        query: {},
      } as unknown as Request;
      const error = run(requireTenant, req);

      expect(error).toBeUndefined();
      expect(req.tenantId).toBe(orgId);
    });

    it.each([
      ['a non-UUID header', { 'x-organization-id': 'tenant-99' }, {}],
      ['a non-UUID query param', {}, { organizationId: 'tenant-99' }],
      ['a nested query param', {}, { organizationId: { a: '1' } }],
    ])('should reject %s from super_admin with 400', (_case, headers, query) => {
      const req = {
        headers,
        user: { id: 'sa', role: 'super_admin', organizationId: null },
        query,
      } as unknown as Request;
      const error = run(requireTenant, req);

      expect(error?.statusCode).toBe(400);
      expect(error?.message).toBe('Invalid organization ID format');
      expect(req.tenantId).toBeUndefined();
    });
  });
});
