import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { logger } from '../common/logger/logger';
import { NestLoggerAdapter } from '../common/logger/nest-logger.adapter';
import { AppConfigModule } from '../config/config.module';
import { closeDatabase, connectDatabase } from '../database';
import { DatabaseModule } from '../database/database.module';
import { MailModule } from '../modules/mail/mail.module';
import { NotificationService } from '../modules/notifications/notification.service';

@Module({
  imports: [AppConfigModule, DatabaseModule, MailModule],
  providers: [NotificationService],
})
class OutboxWorkerModule {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const run = async (): Promise<void> => {
  const loop = process.argv.includes('--loop');
  const app = await NestFactory.createApplicationContext(OutboxWorkerModule, {
    logger: new NestLoggerAdapter(),
    abortOnError: false,
  });
  const notifications = app.get(NotificationService);
  await connectDatabase();

  let running = true;
  process.on('SIGINT', () => {
    running = false;
  });
  process.on('SIGTERM', () => {
    running = false;
  });

  do {
    const result = await notifications.processOutboxBatch();
    if (result.sent > 0 || result.failed > 0) {
      logger.info(`Outbox processed: sent=${result.sent}, failed=${result.failed}`);
    }
    if (!loop) break;
    await sleep(5000);
  } while (running);
};

run()
  .catch((error: unknown) => {
    logger.error(`Outbox worker failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
