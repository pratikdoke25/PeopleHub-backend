import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';

describe('API Docs Integration Tests (/api/docs)', () => {
  it('should serve the OpenAPI 3.1 spec as JSON', async () => {
    const response = await request(app).get('/api/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.1.0');
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining(['/api/health', '/api/v1/users', '/api/v1/users/{id}']),
    );
    expect(response.body.components.schemas).toHaveProperty('User');
    expect(response.body.components.schemas).toHaveProperty('ErrorResponse');
  });

  it('should document request bodies from the Zod validation schemas', async () => {
    const response = await request(app).get('/api/docs/openapi.json');
    const createUser = response.body.components.schemas.CreateUserRequest;

    expect(createUser.required).toEqual(expect.arrayContaining(['name', 'email']));
    expect(createUser.properties.name).toMatchObject({ minLength: 2, maxLength: 100 });
    expect(createUser.properties.email).toMatchObject({ format: 'email' });
  });

  it('should document pagination and search for list endpoints', async () => {
    const response = await request(app).get('/api/docs/openapi.json');
    const names = (params: { in: string; name: string }[]) =>
      params.map((p) => `${p.in}:${p.name}`);

    expect(names(response.body.paths['/api/v1/users'].get.parameters)).toEqual([
      'query:page_no',
      'query:page_size',
      'query:search',
    ]);
    expect(names(response.body.paths['/api/v1/users/search'].post.parameters)).toEqual([
      'header:page_no',
      'header:page_size',
      'header:search',
    ]);
    expect(response.body.components.schemas.UserListResponse.required).toContain('pagination');
  });

  it('should serve the Swagger UI page', async () => {
    const response = await request(app).get('/api/docs/');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('swagger-ui');
  });

  it('should redirect /api/docs to /api/docs/ so relative assets resolve', async () => {
    const response = await request(app).get('/api/docs');

    expect(response.status).toBe(301);
    expect(response.headers.location).toBe('/api/docs/');
  });
});
