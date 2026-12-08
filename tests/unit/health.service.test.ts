import { describe, it, expect } from 'vitest';
import { env } from '../../src/config/env';
import { HealthService } from '../../src/modules/health/health.service';

describe('HealthService Unit Tests', () => {
  const healthService = new HealthService(env);

  it('should return health status object with healthy status', () => {
    const health = healthService.getHealthStatus();

    expect(health).toBeDefined();
    expect(health.status).toBe('healthy');
    expect(typeof health.uptime).toBe('number');
    expect(health.uptime).toBeGreaterThanOrEqual(0);
    expect(health.environment).toBeDefined();
    expect(health.timestamp).toBeDefined();
    expect(health.memory).toHaveProperty('rss');
    expect(health.memory).toHaveProperty('heapTotal');
    expect(health.memory).toHaveProperty('heapUsed');
  });
});
