import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { app } from '../helpers/app';

describe('Malformed requests', () => {
  it('should return 413 for a JSON body over the size limit', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'jane@example.com', password: 'x'.repeat(20 * 1024) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ success: false, message: 'request entity too large' });
  });

  it('should return 400 for a malformed percent-encoding in a URL parameter', async () => {
    const response = await request(app).get('/api/v1/users/%E0%A4%A');

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toContain('Failed to decode param');
  });

  it('should still return 400 with the usual message for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('Invalid JSON payload received');
  });
});
