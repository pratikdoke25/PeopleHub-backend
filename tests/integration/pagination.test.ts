import { randomUUID } from 'crypto';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { LocationRepository } from '../../src/modules/locations/location.repository';
import { OrganizationRepository } from '../../src/modules/organizations/organization.repository';
import { app, nestApp } from '../helpers/app';
import { createUserAndLogin } from '../helpers/auth';
import { setupTestDatabase } from '../helpers/db';

const organizationRepository = nestApp.get(OrganizationRepository);
const locationRepository = nestApp.get(LocationRepository);

setupTestDatabase();

/** A fresh organization (organizations aren't cleared between tests). */
const createOrganization = (name = 'Org') =>
  organizationRepository.create({ name, slug: `org-${randomUUID()}` });

describe('Pagination and search', () => {
  describe('users (GET ?query and POST /search headers)', () => {
    let authHeader: string;

    beforeEach(async () => {
      ({ authHeader } = await createUserAndLogin({ name: 'Alice Admin', role: 'org_admin' }));
      for (const name of ['Bob Builder', 'Carol Singer', 'Dave Builder']) {
        await createUserAndLogin({ name });
      }
    });

    it('should return every user, with pagination info, when no page is requested', async () => {
      const response = await request(app).get('/api/v1/users').set('Authorization', authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(4);
      expect(response.body.pagination).toEqual({
        pageNo: 1,
        pageSize: 4,
        totalItems: 4,
        totalPages: 1,
      });
    });

    it('should return the requested page, oldest first', async () => {
      const response = await request(app)
        .get('/api/v1/users?page_no=2&page_size=3')
        .set('Authorization', authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data.map((u: { name: string }) => u.name)).toEqual(['Dave Builder']);
      expect(response.body.pagination).toEqual({
        pageNo: 2,
        pageSize: 3,
        totalItems: 4,
        totalPages: 2,
      });
    });

    it('should default the page size to 20 when only page_no is given', async () => {
      const response = await request(app)
        .get('/api/v1/users?page_no=1')
        .set('Authorization', authHeader);

      expect(response.body.data).toHaveLength(4);
      expect(response.body.pagination).toMatchObject({ pageNo: 1, pageSize: 20, totalPages: 1 });
    });

    it('should return an empty page past the last one', async () => {
      const response = await request(app)
        .get('/api/v1/users?page_no=5&page_size=3')
        .set('Authorization', authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
      expect(response.body.pagination).toMatchObject({ totalItems: 4, totalPages: 2 });
    });

    it('should search name and email case-insensitively', async () => {
      const byName = await request(app)
        .get('/api/v1/users?search=BUILDER')
        .set('Authorization', authHeader);
      expect(byName.body.data.map((u: { name: string }) => u.name)).toEqual([
        'Bob Builder',
        'Dave Builder',
      ]);
      expect(byName.body.pagination.totalItems).toBe(2);

      const byEmail = await request(app)
        .get('/api/v1/users?search=example.com')
        .set('Authorization', authHeader);
      expect(byEmail.body.data).toHaveLength(4);
    });

    it('should treat LIKE wildcards in the search text literally', async () => {
      const response = await request(app)
        .get('/api/v1/users?search=%25')
        .set('Authorization', authHeader);

      expect(response.body.data).toEqual([]);
    });

    it('should combine search and paging', async () => {
      const response = await request(app)
        .get('/api/v1/users?search=builder&page_no=2&page_size=1')
        .set('Authorization', authHeader);

      expect(response.body.data.map((u: { name: string }) => u.name)).toEqual(['Dave Builder']);
      expect(response.body.pagination).toEqual({
        pageNo: 2,
        pageSize: 1,
        totalItems: 2,
        totalPages: 2,
      });
    });

    it('should answer POST /search with headers exactly like GET with a query string', async () => {
      const viaGet = await request(app)
        .get('/api/v1/users?search=builder&page_no=1&page_size=1')
        .set('Authorization', authHeader);
      const viaPost = await request(app)
        .post('/api/v1/users/search')
        .set('Authorization', authHeader)
        .set('page_no', '1')
        .set('page_size', '1')
        .set('search', 'builder');

      expect(viaPost.status).toBe(200);
      expect({ ...viaPost.body, timestamp: undefined }).toEqual({
        ...viaGet.body,
        timestamp: undefined,
      });
    });

    it('should return every user from POST /search without headers', async () => {
      const response = await request(app)
        .post('/api/v1/users/search')
        .set('Authorization', authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(4);
    });

    it('should ignore query-string parameters on POST /search', async () => {
      const response = await request(app)
        .post('/api/v1/users/search?page_size=1')
        .set('Authorization', authHeader);

      expect(response.body.data).toHaveLength(4);
    });

    it('should not find users of another organization', async () => {
      const otherOrg = await createOrganization();
      await createUserAndLogin({ name: 'Bob Outsider', organizationId: otherOrg.id });

      const response = await request(app)
        .post('/api/v1/users/search')
        .set('Authorization', authHeader)
        .set('search', 'bob');

      expect(response.body.data.map((u: { name: string }) => u.name)).toEqual(['Bob Builder']);
    });

    it.each([
      ['page_no', '0', 'get'],
      ['page_no', 'abc', 'get'],
      ['page_size', '101', 'get'],
      ['page_size', '2.5', 'post'],
      ['search', 'x'.repeat(101), 'post'],
    ] as const)('should return 400 for %s=%s (%s)', async (field, value, method) => {
      const response =
        method === 'get'
          ? await request(app)
              .get(`/api/v1/users?${field}=${value}`)
              .set('Authorization', authHeader)
          : await request(app)
              .post('/api/v1/users/search')
              .set('Authorization', authHeader)
              .set(field, value);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toEqual([expect.objectContaining({ field })]);
    });

    it('should require authentication for POST /search', async () => {
      const response = await request(app).post('/api/v1/users/search');
      expect(response.status).toBe(401);
    });
  });

  describe('organizations', () => {
    it('should search by name and slug, for super admins only', async () => {
      const marker = randomUUID().slice(0, 8);
      await organizationRepository.create({ name: `Zeta ${marker}`, slug: `zeta-${marker}` });
      await organizationRepository.create({ name: 'Other', slug: `other-${marker}` });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .post('/api/v1/organizations/search')
        .set('Authorization', superAdmin.authHeader)
        .set('search', marker)
        .set('page_size', '1');

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.pagination).toEqual({
        pageNo: 1,
        pageSize: 1,
        totalItems: 2,
        totalPages: 2,
      });

      const user = await createUserAndLogin();
      const forbidden = await request(app)
        .post('/api/v1/organizations/search')
        .set('Authorization', user.authHeader);
      expect(forbidden.status).toBe(403);
    });
  });

  describe('locations', () => {
    it('should search address fields within the selected organization', async () => {
      const org = await createOrganization();
      const otherOrg = await createOrganization();
      const base = { address: null, state: null, country: 'US', postalCode: null };
      await locationRepository.create({
        ...base,
        name: 'HQ',
        city: 'Pune',
        organizationId: org.id,
      });
      await locationRepository.create({
        ...base,
        name: 'Lab',
        city: 'Oslo',
        organizationId: org.id,
      });
      await locationRepository.create({
        ...base,
        name: 'Remote',
        city: 'Pune',
        organizationId: otherOrg.id,
      });
      const superAdmin = await createUserAndLogin({ role: 'super_admin' });

      const response = await request(app)
        .get('/api/v1/locations?search=pune')
        .set('Authorization', superAdmin.authHeader)
        .set('x-organization-id', org.id);

      expect(response.status).toBe(200);
      expect(response.body.data.map((l: { name: string }) => l.name)).toEqual(['HQ']);
      expect(response.body.pagination.totalItems).toBe(1);
    });
  });
});
