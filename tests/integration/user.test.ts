import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin, TEST_PASSWORD } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const organizationRepository = nestApp.get(OrganizationRepository);

setupTestDatabase();

const MISSING_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('User API Integration Tests (/api/v1/users)', () => {
  describe('authentication', () => {
    it.each([
      ['get', '/api/v1/users'],
      ['get', '/api/v1/users/me'],
      ['post', '/api/v1/users'],
      ['get', `/api/v1/users/${MISSING_ID}`],
      ['patch', `/api/v1/users/${MISSING_ID}`],
      ['delete', `/api/v1/users/${MISSING_ID}`],
    ] as const)('should return 401 for %s %s without an access token', async (method, url) => {
      const response = await request(app)[method](url);

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/v1/users', () => {
    const payload = {
      name: 'New Hire',
      email: 'new.hire@example.com',
      password: TEST_PASSWORD,
      role: 'manager',
    };

    it('should let an admin create a user who can then log in', async () => {
      const admin = await createUserAndLogin({ role: 'admin' });

      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', admin.authHeader)
        .send(payload);

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({ email: payload.email, role: 'manager' });
      expect(response.body.data).not.toHaveProperty('passwordHash');

      const loginResponse = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: payload.email, password: TEST_PASSWORD });
      expect(loginResponse.status).toBe(200);
    });

    it('should return 403 for a non-admin', async () => {
      const user = await createUserAndLogin();

      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', user.authHeader)
        .send(payload);

      expect(response.status).toBe(403);
    });

    it('should return 400 when the password is missing', async () => {
      const admin = await createUserAndLogin({ role: 'admin' });

      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', admin.authHeader)
        .send({ name: 'No Password', email: 'nopass@example.com' });

      expect(response.status).toBe(400);
      expect(response.body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'password' })]),
      );
    });

    it('should return 409 when the email already exists', async () => {
      const admin = await createUserAndLogin({ role: 'admin', email: 'admin@example.com' });

      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', admin.authHeader)
        .send({ ...payload, email: 'ADMIN@example.com' });

      expect(response.status).toBe(409);
      expect(response.body.message).toContain('already exists');
    });

    it('should return 404 when the organization does not exist', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .post('/api/v1/users')
        .set('Authorization', superAdmin.authHeader)
        .send({
          name: 'Orphan',
          email: 'orphan@example.com',
          password: TEST_PASSWORD,
          organizationId: MISSING_ID,
        });

      expect(response.status).toBe(404);
      expect(response.body.message).toBe(`Organization with id '${MISSING_ID}' not found`);
    });
  });

  describe('GET /api/v1/users/me', () => {
    it('should return the current authenticated user', async () => {
      const { user, authHeader } = await createUserAndLogin();

      const response = await request(app).get('/api/v1/users/me').set('Authorization', authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ id: user.id, email: user.email });
      expect(response.body.data).not.toHaveProperty('passwordHash');
    });

    it('should return 401 when the token is invalid', async () => {
      const response = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer invalid-token');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/users', () => {
    it('should return all users without password hashes', async () => {
      await createUserAndLogin();
      const viewer = await createUserAndLogin();

      const response = await request(app)
        .get('/api/v1/users')
        .set('Authorization', viewer.authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(2);
      for (const user of response.body.data) {
        expect(user).not.toHaveProperty('passwordHash');
      }
    });

    it('should return 400 when a super_admin selects an organization by a non-UUID id', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      for (const req of [
        request(app).get('/api/v1/users').set('x-organization-id', 'not-a-uuid'),
        request(app).get('/api/v1/users?organizationId[a]=1'),
      ]) {
        const response = await req.set('Authorization', superAdmin.authHeader);
        expect(response.status).toBe(400);
        expect(response.body.message).toBe('Invalid organization ID format');
      }
    });
  });

  describe('GET /api/v1/users/:id', () => {
    it('should return the user when the ID exists', async () => {
      const viewer = await createUserAndLogin();

      const response = await request(app)
        .get(`/api/v1/users/${viewer.user.id}`)
        .set('Authorization', viewer.authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(viewer.user.id);
    });

    it('should return 400 when the ID is not a valid UUID', async () => {
      const viewer = await createUserAndLogin();

      const response = await request(app)
        .get('/api/v1/users/not-a-uuid')
        .set('Authorization', viewer.authHeader);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 404 when the user does not exist', async () => {
      const viewer = await createUserAndLogin();

      const response = await request(app)
        .get(`/api/v1/users/${MISSING_ID}`)
        .set('Authorization', viewer.authHeader);

      expect(response.status).toBe(404);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('PATCH /api/v1/users/:id', () => {
    it('should let users update their own profile', async () => {
      const self = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${self.user.id}`)
        .set('Authorization', self.authHeader)
        .send({ name: 'Renamed' });

      expect(response.status).toBe(200);
      expect(response.body.data.name).toBe('Renamed');
    });

    it("should return 403 when a non-admin updates someone else's profile", async () => {
      const other = await createUserAndLogin();
      const self = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${other.user.id}`)
        .set('Authorization', self.authHeader)
        .send({ name: 'Hacked' });

      expect(response.status).toBe(403);
    });

    it('should return 403 when a non-admin tries to change their own role', async () => {
      const self = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${self.user.id}`)
        .set('Authorization', self.authHeader)
        .send({ role: 'admin' });

      expect(response.status).toBe(403);
      expect(response.body.message).toBe('Only admins can change user roles');
    });

    it("should let an admin change another user's role", async () => {
      const target = await createUserAndLogin();
      const admin = await createUserAndLogin({ role: 'admin' });

      const response = await request(app)
        .patch(`/api/v1/users/${target.user.id}`)
        .set('Authorization', admin.authHeader)
        .send({ role: 'manager' });

      expect(response.status).toBe(200);
      expect(response.body.data.role).toBe('manager');
    });

    it('should return 409 when changing the email to one that is taken', async () => {
      await createUserAndLogin({ email: 'taken@example.com' });
      const self = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${self.user.id}`)
        .set('Authorization', self.authHeader)
        .send({ email: 'taken@example.com' });

      expect(response.status).toBe(409);
    });

    it('should return 404 when a super_admin moves a user to a missing organization', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      const target = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${target.user.id}`)
        .set('Authorization', superAdmin.authHeader)
        .send({ organizationId: MISSING_ID });

      expect(response.status).toBe(404);
      expect(response.body.message).toBe(`Organization with id '${MISSING_ID}' not found`);
    });

    it('should return 400 when the body is empty', async () => {
      const self = await createUserAndLogin();

      const response = await request(app)
        .patch(`/api/v1/users/${self.user.id}`)
        .set('Authorization', self.authHeader)
        .send({});

      expect(response.status).toBe(400);
    });
  });

  describe('DELETE /api/v1/users/:id', () => {
    it("should let an admin delete a user and end that user's sessions", async () => {
      const target = await createUserAndLogin();
      const admin = await createUserAndLogin({ role: 'admin' });

      const response = await request(app)
        .delete(`/api/v1/users/${target.user.id}`)
        .set('Authorization', admin.authHeader);
      expect(response.status).toBe(204);

      const check = await request(app)
        .get(`/api/v1/users/${target.user.id}`)
        .set('Authorization', admin.authHeader);
      expect(check.status).toBe(404);

      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: target.tokens.refreshToken });
      expect(refresh.status).toBe(401);
    });

    it('should return 403 for a non-admin', async () => {
      const self = await createUserAndLogin();

      const response = await request(app)
        .delete(`/api/v1/users/${self.user.id}`)
        .set('Authorization', self.authHeader);

      expect(response.status).toBe(403);
    });

    it('should return 404 when the user does not exist', async () => {
      const admin = await createUserAndLogin({ role: 'admin' });

      const response = await request(app)
        .delete(`/api/v1/users/${MISSING_ID}`)
        .set('Authorization', admin.authHeader);

      expect(response.status).toBe(404);
    });
  });

  describe('Multi-Tenant User Isolation', () => {
    it('should isolate users between organizations for organization admins', async () => {
      const adminA = await createUserAndLogin({ role: 'org_admin' });
      const orgAId = adminA.user.organizationId!;

      // Create a user in Org A
      const userA = await createUserAndLogin({ role: 'user', organizationId: orgAId });

      // Create Org B and user B
      const orgB = await organizationRepository.create({
        name: 'Beta Tenant',
        slug: 'beta-tenant',
      });
      const adminB = await createUserAndLogin({
        role: 'org_admin',
        organizationId: orgB.id,
      });
      expect(adminB.user.organizationId).toBe(orgB.id);
      const userB = await createUserAndLogin({
        role: 'user',
        organizationId: orgB.id,
      });

      // Admin A listing users should only see users in Org A
      const listResA = await request(app)
        .get('/api/v1/users')
        .set('Authorization', adminA.authHeader);
      expect(listResA.status).toBe(200);
      const userIdsA = listResA.body.data.map((u: { id: string }) => u.id);
      expect(userIdsA).toContain(userA.user.id);
      expect(userIdsA).not.toContain(userB.user.id);

      // Admin A attempting to update User B must be rejected with 404
      const patchCross = await request(app)
        .patch(`/api/v1/users/${userB.user.id}`)
        .set('Authorization', adminA.authHeader)
        .send({ name: 'Hacked' });
      expect(patchCross.status).toBe(404);

      // Admin A attempting to delete User B must be rejected with 404
      const deleteCross = await request(app)
        .delete(`/api/v1/users/${userB.user.id}`)
        .set('Authorization', adminA.authHeader);
      expect(deleteCross.status).toBe(404);
    });
  });
});
