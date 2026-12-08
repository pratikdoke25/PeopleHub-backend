import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from './app.factory';
import { logger } from './common/logger/logger';
import { env } from './config/env';
import { closeDatabase, connectDatabase } from './database';

let app: NestExpressApplication | undefined;

const start = async (): Promise<void> => {
  app = await createApp();

  // Fail fast if the database is unreachable instead of erroring on the first request.
  await connectDatabase();
  logger.info('🗄️  Connected to PostgreSQL');

  await app.listen(env.PORT, env.HOST);
  logger.info(`🚀 Server running in ${env.NODE_ENV} mode at http://${env.HOST}:${env.PORT}`);
  logger.info(`🩺 Health check available at http://${env.HOST}:${env.PORT}/api/health`);
  if (env.SWAGGER_ENABLED) {
    logger.info(`📚 API docs available at http://${env.HOST}:${env.PORT}/api/docs`);
  }
};

// Graceful shutdown handler
const shutdown = (signal: string) => {
  logger.warn(`Received ${signal}. Shutting down gracefully...`);

  // Force close if graceful shutdown takes too long (10 seconds timeout)
  setTimeout(() => {
    logger.error('Forcefully terminating process after timeout.');
    process.exit(1);
  }, 10000).unref();

  const closeDb = () =>
    closeDatabase()
      .then(() => logger.info('Database connections closed.'))
      .finally(() => process.exit(0));

  if (!app) {
    void closeDb();
    return;
  }

  // Stops accepting connections and waits for in-flight requests, then runs the modules'
  // shutdown hooks (the database module closes its connections).
  void app.close().finally(() => {
    logger.info('HTTP server closed.');
    void closeDb();
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason: unknown) => {
  logger.error('Unhandled Promise Rejection:', reason);
  // Optional: in production, you may want to exit after unhandled rejections
});

process.on('uncaughtException', (error: Error) => {
  logger.error(`Uncaught Exception: ${error.message}`, error.stack);
  process.exit(1);
});

start().catch((error: unknown) => {
  logger.error('❌ Failed to start server:', error);
  void closeDatabase().finally(() => process.exit(1));
});
