import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { NestLoggerAdapter } from './common/logger/nest-logger.adapter';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { requestLogger } from './common/middleware/request-logger.middleware';
import { appConfig, type AppConfig } from './config/app.config';
import { createDocsRouter } from './docs/docs.router';

/**
 * Creates and configures the NestJS application without connecting to the database or listening,
 * so tests can drive it directly (`main.ts` does both when the server starts).
 *
 * Global middleware is registered here, in order, ahead of the routes: security headers, CORS,
 * body parsing, request logging and the API docs.
 */
export const createApp = async (): Promise<NestExpressApplication> => {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new NestLoggerAdapter(),
    // Report startup errors to the caller (main.ts logs them and exits) instead of aborting.
    abortOnError: false,
    // Registered below, after Helmet and CORS, with the request size limits.
    bodyParser: false,
  });
  const config = app.get<AppConfig>(appConfig.KEY);

  // Parse query strings like Express 4 did (nested objects/arrays); Express 5 defaults to 'simple'.
  app.set('query parser', 'extended');

  // Security & correlation middleware
  app.use(requestIdMiddleware);
  app.use(helmet());

  // CORS configuration
  const allowedOrigins =
    config.CORS_ORIGIN === '*' ? '*' : config.CORS_ORIGIN.split(',').map((o) => o.trim());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  // Request parsing
  app.useBodyParser('json', { limit: '10kb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '10kb' });

  // HTTP Request logger (disabled during automated test runs)
  if (config.NODE_ENV !== 'test') {
    app.use(requestLogger);
  }

  // API documentation (Swagger UI + OpenAPI JSON)
  if (config.SWAGGER_ENABLED) {
    app.use('/api/docs', createDocsRouter());
  }

  return app;
};
