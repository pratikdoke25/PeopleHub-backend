import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../helpers/app';

describe('GET /api/health Integration Tests', () => {
  it('should return 200 OK with health check status', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('success', true);
    expect(response.body).toHaveProperty('message', 'Service is healthy');
    expect(response.body.data).toHaveProperty('status', 'healthy');
    expect(response.body.data).toHaveProperty('uptime');
    expect(response.body.data).toHaveProperty('environment');
    expect(response.body.data).toHaveProperty('memory');
    expect(response.body).toHaveProperty('timestamp');
  });

  it('should return 404 for undefined routes', async () => {
    const response = await request(app).get('/api/non-existent-route');

    expect(response.status).toBe(404);
    expect(response.body).toHaveProperty('success', false);
    expect(response.body.message).toContain('not found');
  });
});
