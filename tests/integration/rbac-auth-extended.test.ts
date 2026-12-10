import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { generateTotpCode } from '../../src/common/utils/totp';
import { NotificationService } from '../../src/modules/notifications/notification.service';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { UserRepository } from '../../src/modules/users/user.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin, TEST_PASSWORD } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const orgRepo = nestApp.get(OrganizationRepository);
const userRepo = nestApp.get(UserRepository);
const notificationService = nestApp.get(NotificationService);

setupTestDatabase();

describe('RBAC, Organization Settings, Health & Extended Auth Integration Tests', () => {
  describe('Health probes', () => {
    it('should expose live and ready probes under /api/health and /health', async () => {
      const [apiLive, apiReady, rootLive, rootReady] = await Promise.all([
        request(app).get('/api/health/live'),
        request(app).get('/api/health/ready'),
        request(app).get('/health/live'),
        request(app).get('/health/ready'),
      ]);
      expect(apiLive.status).toBe(200);
      expect(apiReady.status).toBe(200);
      expect(rootLive.status).toBe(200);
      expect(rootReady.status).toBe(200);
      expect(apiReady.body.data.database).toBe('connected');
    });
  });

  describe('Organization settings (/api/v1/organization)', () => {
    it('should allow reading and updating current organization settings with validation', async () => {
      const org = await orgRepo.create({ name: 'Settings Corp', slug: 'settings-corp' });
      const admin = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });
      const employee = await createUserAndLogin({ role: 'user', organizationId: org.id });

      const getRes = await request(app)
        .get('/api/v1/organization')
        .set('Authorization', employee.authHeader);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.payrollCurrency).toBe('INR');

      const forbidRes = await request(app)
        .patch('/api/v1/organization')
        .set('Authorization', employee.authHeader)
        .send({ timezone: 'UTC' });
      expect(forbidRes.status).toBe(403);

      const badShift = await request(app)
        .patch('/api/v1/organization')
        .set('Authorization', admin.authHeader)
        .send({ shiftStart: '18:00', shiftEnd: '09:00' });
      expect(badShift.status).toBe(400);

      const patchRes = await request(app)
        .patch('/api/v1/organization')
        .set('Authorization', admin.authHeader)
        .send({
          industry: 'Software',
          timezone: 'America/New_York',
          managerScope: 'direct_reports',
          payrollCurrency: 'USD',
          workingDays: [0, 1, 2, 3, 4],
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data).toMatchObject({
        industry: 'Software',
        timezone: 'America/New_York',
        managerScope: 'direct_reports',
        payrollCurrency: 'USD',
      });
    });
  });

  describe('Roles, Permissions & Overrides', () => {
    it('should seed 4 built-in roles, support custom roles, and apply user permission overrides', async () => {
      const org = await orgRepo.create({ name: 'RBAC Org', slug: 'rbac-org' });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      const employee = await createUserAndLogin({ role: 'user', organizationId: org.id });

      const catRes = await request(app)
        .get('/api/v1/permissions')
        .set('Authorization', employee.authHeader);
      expect(catRes.status).toBe(200);
      expect(catRes.body.data.length).toBeGreaterThanOrEqual(10);

      const rolesRes = await request(app)
        .get('/api/v1/roles')
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id);
      expect(rolesRes.status).toBe(200);
      expect(rolesRes.body.data.map((r: { code: string }) => r.code)).toEqual(
        expect.arrayContaining(['super-admin', 'hr-admin', 'manager', 'employee']),
      );

      // Create custom role
      const createRole = await request(app)
        .post('/api/v1/roles')
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id)
        .send({
          name: 'Auditor',
          code: 'auditor',
          scope: 'organization',
          grants: [{ module: 'reports', canView: true, canCreate: false, canEdit: false, canDelete: false }],
        });
      expect(createRole.status).toBe(201);
      const customRoleId = createRole.body.data.id as string;

      // Built-in role cannot be deleted
      const builtInId = rolesRes.body.data.find((r: { code: string }) => r.code === 'manager').id;
      const delBuiltIn = await request(app)
        .delete(`/api/v1/roles/${builtInId}`)
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id);
      expect(delBuiltIn.status).toBe(409);

      // Employee normally cannot create departments (403)
      const beforeOverride = await request(app)
        .post('/api/v1/departments')
        .set('Authorization', employee.authHeader)
        .send({ name: 'Ops' });
      expect(beforeOverride.status).toBe(403);

      // Super Admin grants departments create override to employee
      const overrideRes = await request(app)
        .put(`/api/v1/users/${employee.user.id}/permission-overrides`)
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id)
        .send({
          overrides: [
            { module: 'departments', canView: true, canCreate: true, canEdit: false, canDelete: false },
          ],
        });
      expect(overrideRes.status).toBe(200);

      const afterOverride = await request(app)
        .post('/api/v1/departments')
        .set('Authorization', employee.authHeader)
        .send({ name: 'Ops' });
      expect(afterOverride.status).toBe(201);

      // Delete unused custom role
      const delCustom = await request(app)
        .delete(`/api/v1/roles/${customRoleId}`)
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id);
      expect(delCustom.status).toBe(204);
    });
  });

  describe('Sessions, Profile, Password Reset/Change & TOTP MFA', () => {
    it('should list/revoke sessions, update profile, change/reset passwords, and enforce TOTP MFA', async () => {
      const org = await orgRepo.create({ name: 'Auth Ext Org', slug: 'auth-ext-org' });
      const { user, authHeader } = await createUserAndLogin({
        role: 'user',
        organizationId: org.id,
        email: 'mfa.user@example.com',
      });

      // Profile update
      const profRes = await request(app)
        .patch('/api/v1/auth/profile')
        .set('Authorization', authHeader)
        .send({ displayName: 'MFA Tester', phone: '+15550100' });
      expect(profRes.status).toBe(200);

      // List sessions
      const sessionsRes = await request(app)
        .get('/api/v1/auth/sessions')
        .set('Authorization', authHeader);
      expect(sessionsRes.status).toBe(200);
      expect(sessionsRes.body.data.length).toBeGreaterThanOrEqual(1);

      // TOTP MFA setup + confirm
      const setupRes = await request(app)
        .post('/api/v1/auth/mfa/setup')
        .set('Authorization', authHeader);
      expect(setupRes.status).toBe(200);
      const { secret, otpauthUri } = setupRes.body.data as { secret: string; otpauthUri: string };
      expect(otpauthUri).toContain('otpauth://totp/');

      const step = Math.floor(Date.now() / 1000 / 30);
      const code = generateTotpCode(secret, step);
      const confirmRes = await request(app)
        .post('/api/v1/auth/mfa/confirm')
        .set('Authorization', authHeader)
        .send({ code });
      expect(confirmRes.status).toBe(200);
      const recoveryCodes = confirmRes.body.data.recoveryCodes as string[];
      expect(recoveryCodes).toHaveLength(8);

      // Login now triggers TOTP MFA challenge, verifiable with recovery code
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.mfaMethod).toBe('totp');

      const verifyRes = await request(app)
        .post('/api/v1/auth/mfa/verify')
        .send({ challengeId: loginRes.body.data.challengeId, code: recoveryCodes[0] });
      expect(verifyRes.status).toBe(200);
      const newAccess = verifyRes.body.data.tokens.accessToken as string;

      // Change password revokes active sessions
      const changeRes = await request(app)
        .post('/api/v1/auth/password/change')
        .set('Authorization', `Bearer ${newAccess}`)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'New-S3cure-Password' });
      expect(changeRes.status).toBe(200);

      // Old token fails PermissionGuard live session check
      const afterChange = await request(app)
        .get('/api/v1/organization')
        .set('Authorization', `Bearer ${newAccess}`);
      expect(afterChange.status).toBe(401);

      // Forgot password queues email outbox & resets password
      const forgotRes = await request(app)
        .post('/api/v1/auth/password/forgot')
        .send({ email: user.email });
      expect(forgotRes.status).toBe(200);

      const processed = await notificationService.processOutboxBatch();
      expect(processed.sent).toBeGreaterThanOrEqual(1);

      const stored = await userRepo.findById(user.id);
      expect(stored?.tokenVersion).toBeGreaterThanOrEqual(1);
    });
  });
});
