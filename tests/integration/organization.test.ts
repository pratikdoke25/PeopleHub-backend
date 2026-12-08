import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const organizationRepository = nestApp.get(OrganizationRepository);

setupTestDatabase();

describe('Organization API Integration Tests (/api/v1/organizations)', () => {
  describe('Authentication and Permissions', () => {
    it('should return 401 when unauthenticated', async () => {
      const response = await request(app).get('/api/v1/organizations');
      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should return 403 when an org user tries to list all organizations', async () => {
      const user = await createUserAndLogin({ role: 'user' });
      const response = await request(app)
        .get('/api/v1/organizations')
        .set('Authorization', user.authHeader);

      expect(response.status).toBe(403);
      expect(response.body.message).toContain('permission');
    });

    it('should return 403 when an org admin tries to list all organizations', async () => {
      const admin = await createUserAndLogin({ role: 'org_admin' });
      const response = await request(app)
        .get('/api/v1/organizations')
        .set('Authorization', admin.authHeader);

      expect(response.status).toBe(403);
    });

    it('should allow super_admin to list all organizations', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      const response = await request(app)
        .get('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader);

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('POST /api/v1/organizations', () => {
    it('should allow super_admin to create an organization', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      const response = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: 'Acme Corporation', slug: 'acme-corp' });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        name: 'Acme Corporation',
        slug: 'acme-corp',
      });
      expect(response.body.data.id).toBeDefined();
    });

    it('should auto-generate slug if not provided', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      const response = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: 'Globex Industries Inc' });

      expect(response.status).toBe(201);
      expect(response.body.data.slug).toBe('globex-industries-inc');
    });

    it('should return 409 when slug already exists', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: 'Omega Tech', slug: 'omega-tech' });

      const duplicate = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: 'Omega Technologies', slug: 'omega-tech' });

      expect(duplicate.status).toBe(409);
      expect(duplicate.body.message).toContain('already exists');
    });

    it('should return 409 when a concurrent request takes the slug first', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });
      await organizationRepository.create({ name: 'Race Co', slug: 'race-co' });
      // The pre-insert check misses the existing row, as it would during a race.
      vi.spyOn(organizationRepository, 'findBySlug').mockResolvedValueOnce(null);

      const response = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: 'Race Company', slug: 'race-co' });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe("Organization with slug 'race-co' already exists");
    });

    it('should return 400 when no slug can be generated from the name', async () => {
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', superAdmin.authHeader)
        .send({ name: '東京株式会社' });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('provide a slug');
    });

    it('should return 403 when org_admin attempts to create an organization', async () => {
      const orgAdmin = await createUserAndLogin({ role: 'org_admin' });
      const response = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', orgAdmin.authHeader)
        .send({ name: 'Unauthorized Corp' });

      expect(response.status).toBe(403);
    });
  });

  describe('GET /api/v1/organizations/:id', () => {
    it('should allow member of organization to view their organization details', async () => {
      const org = await organizationRepository.create({ name: 'Stark Industries', slug: 'stark' });
      const member = await createUserAndLogin({ role: 'user', organizationId: org.id });

      const response = await request(app)
        .get(`/api/v1/organizations/${org.id}`)
        .set('Authorization', member.authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(org.id);
      expect(response.body.data.name).toBe('Stark Industries');
    });

    it('should return 404 when a member attempts to view another organization', async () => {
      const orgA = await organizationRepository.create({ name: 'Wayne Corp', slug: 'wayne' });
      const orgB = await organizationRepository.create({ name: 'LexCorp', slug: 'lexcorp' });
      const memberA = await createUserAndLogin({ role: 'user', organizationId: orgA.id });

      const response = await request(app)
        .get(`/api/v1/organizations/${orgB.id}`)
        .set('Authorization', memberA.authHeader);

      expect(response.status).toBe(404);
    });

    it('should allow super_admin to view any organization', async () => {
      const org = await organizationRepository.create({ name: 'Cyberdyne', slug: 'cyberdyne' });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .get(`/api/v1/organizations/${org.id}`)
        .set('Authorization', superAdmin.authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data.id).toBe(org.id);
    });
  });

  describe('PATCH & DELETE /api/v1/organizations/:id', () => {
    it('should allow org_admin to update their own organization name', async () => {
      const org = await organizationRepository.create({ name: 'Umbrella Corp', slug: 'umbrella' });
      const orgAdmin = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });

      const response = await request(app)
        .patch(`/api/v1/organizations/${org.id}`)
        .set('Authorization', orgAdmin.authHeader)
        .send({ name: 'Umbrella Corporation Global' });

      expect(response.status).toBe(200);
      expect(response.body.data.name).toBe('Umbrella Corporation Global');
    });

    it('should forbid org_admin from deleting an organization', async () => {
      const org = await organizationRepository.create({ name: 'Aperture', slug: 'aperture' });
      const orgAdmin = await createUserAndLogin({ role: 'org_admin', organizationId: org.id });

      const response = await request(app)
        .delete(`/api/v1/organizations/${org.id}`)
        .set('Authorization', orgAdmin.authHeader);

      expect(response.status).toBe(403);
    });

    it('should allow super_admin to delete an organization', async () => {
      const org = await organizationRepository.create({ name: 'Initech', slug: 'initech' });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .delete(`/api/v1/organizations/${org.id}`)
        .set('Authorization', superAdmin.authHeader);

      expect(response.status).toBe(204);

      const check = await organizationRepository.findById(org.id);
      expect(check).toBeNull();
    });
  });
});
