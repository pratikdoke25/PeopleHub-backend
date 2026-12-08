import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Express } from 'express';
import { createApp } from '../../src/app.factory';

/**
 * The NestJS application under test, built once per test file (Vitest gives each file its own
 * module registry). Get its providers with `nestApp.get(...)`, e.g. `nestApp.get(OtpService)`.
 *
 * Building it doesn't connect to a database; `setupTestDatabase()` provides one.
 */
export const nestApp: NestExpressApplication = await (await createApp()).init();

/** The application's Express instance, for Supertest: `request(app).get('/api/health')`. */
export const app: Express = nestApp.getHttpAdapter().getInstance();
