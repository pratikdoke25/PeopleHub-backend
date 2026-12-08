import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const organizationRepository = nestApp.get(OrganizationRepository);

setupTestDatabase();

describe('Location API Integration Tests - Multi-Tenant Isolation (/api/v1/locations)', () => {
  describe('Authentication & Tenant Context', () => {
    it('should return 401 when unauthenticated', async () => {
      const response = await request(app).get('/api/v1/locations');
      expect(response.status).toBe(401);
    });

    it('should return 403 when a user with no organization calls /locations', async () => {
      const user = await createUserAndLogin({ role: 'user', organizationId: null });
      const response = await request(app)
        .get('/api/v1/locations')
        .set('Authorization', user.authHeader);

      expect(response.status).toBe(403);
      expect(response.body.message).toContain('not associated with an organization');
    });
  });

  describe('Multi-Tenant Data Isolation', () => {
    it('should isolate locations strictly between organizations', async () => {
      // 1. Create two distinct organizations
      const orgA = await organizationRepository.create({
        name: 'Tenant Alpha',
        slug: 'tenant-alpha',
      });
      const orgB = await organizationRepository.create({
        name: 'Tenant Beta',
        slug: 'tenant-beta',
      });

      // 2. Create admins and users for both organizations
      const adminA = await createUserAndLogin({ role: 'org_admin', organizationId: orgA.id });
      const adminB = await createUserAndLogin({ role: 'org_admin', organizationId: orgB.id });
      const userA = await createUserAndLogin({ role: 'user', organizationId: orgA.id });

      // 3. Admin A creates location in Org A
      const createResA = await request(app)
        .post('/api/v1/locations')
        .set('Authorization', adminA.authHeader)
        .send({
          name: 'Alpha HQ',
          address: '100 Alpha Blvd',
          city: 'Austin',
          state: 'TX',
          country: 'US',
          postalCode: '78701',
        });
      expect(createResA.status).toBe(201);
      const locA = createResA.body.data;
      expect(locA.organizationId).toBe(orgA.id);

      // 4. Admin B creates location in Org B
      const createResB = await request(app)
        .post('/api/v1/locations')
        .set('Authorization', adminB.authHeader)
        .send({
          name: 'Beta HQ',
          address: '200 Beta Way',
          city: 'Seattle',
          state: 'WA',
          country: 'US',
          postalCode: '98101',
        });
      expect(createResB.status).toBe(201);
      const locB = createResB.body.data;
      expect(locB.organizationId).toBe(orgB.id);

      // 5. Admin A lists locations -> MUST ONLY see Alpha HQ
      const listA = await request(app)
        .get('/api/v1/locations')
        .set('Authorization', adminA.authHeader);
      expect(listA.status).toBe(200);
      expect(listA.body.data).toHaveLength(1);
      expect(listA.body.data[0].id).toBe(locA.id);
      expect(listA.body.data[0].name).toBe('Alpha HQ');

      // 6. User A lists locations -> MUST ONLY see Alpha HQ
      const listUserA = await request(app)
        .get('/api/v1/locations')
        .set('Authorization', userA.authHeader);
      expect(listUserA.status).toBe(200);
      expect(listUserA.body.data).toHaveLength(1);
      expect(listUserA.body.data[0].id).toBe(locA.id);

      // 7. Admin B lists locations -> MUST ONLY see Beta HQ
      const listB = await request(app)
        .get('/api/v1/locations')
        .set('Authorization', adminB.authHeader);
      expect(listB.status).toBe(200);
      expect(listB.body.data).toHaveLength(1);
      expect(listB.body.data[0].id).toBe(locB.id);
      expect(listB.body.data[0].name).toBe('Beta HQ');

      // 8. Cross-Tenant Read Prevention: Admin A tries to GET Beta's location
      const crossGet = await request(app)
        .get(`/api/v1/locations/${locB.id}`)
        .set('Authorization', adminA.authHeader);
      expect(crossGet.status).toBe(404);
      expect(crossGet.body.message).toContain('not found');

      // 9. Cross-Tenant Update Prevention: Admin A tries to PATCH Beta's location
      const crossPatch = await request(app)
        .patch(`/api/v1/locations/${locB.id}`)
        .set('Authorization', adminA.authHeader)
        .send({ name: 'Hacked Beta Name' });
      expect(crossPatch.status).toBe(404);

      // 10. Cross-Tenant Delete Prevention: Admin A tries to DELETE Beta's location
      const crossDelete = await request(app)
        .delete(`/api/v1/locations/${locB.id}`)
        .set('Authorization', adminA.authHeader);
      expect(crossDelete.status).toBe(404);

      // Verify Beta's location is intact and unchanged
      const verifyB = await request(app)
        .get(`/api/v1/locations/${locB.id}`)
        .set('Authorization', adminB.authHeader);
      expect(verifyB.status).toBe(200);
      expect(verifyB.body.data.name).toBe('Beta HQ');
    });

    it('should prevent regular users from creating or modifying locations', async () => {
      const org = await organizationRepository.create({ name: 'Gamma Corp', slug: 'gamma-corp' });
      const user = await createUserAndLogin({ role: 'user', organizationId: org.id });

      const createRes = await request(app)
        .post('/api/v1/locations')
        .set('Authorization', user.authHeader)
        .send({ name: 'Unauthorized Location' });

      expect(createRes.status).toBe(403);
    });

    it('should allow super_admin to manage locations across organizations', async () => {
      const org = await organizationRepository.create({ name: 'Delta Corp', slug: 'delta-corp' });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      // Super admin creates location on behalf of Delta Corp
      const createRes = await request(app)
        .post('/api/v1/locations')
        .set('Authorization', superAdmin.authHeader)
        .send({
          organizationId: org.id,
          name: 'Delta Data Center',
          city: 'Chicago',
        });
      expect(createRes.status).toBe(201);
      const locId = createRes.body.data.id;

      // Super admin retrieves location
      const getRes = await request(app)
        .get(`/api/v1/locations/${locId}`)
        .set('Authorization', superAdmin.authHeader);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.name).toBe('Delta Data Center');

      // Super admin deletes location
      const deleteRes = await request(app)
        .delete(`/api/v1/locations/${locId}`)
        .set('Authorization', superAdmin.authHeader);
      expect(deleteRes.status).toBe(204);
    });
  });
});
