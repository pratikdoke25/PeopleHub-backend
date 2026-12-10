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
class WeeklyDigestModule {}

const run = async (): Promise<void> => {
  const app = await NestFactory.createApplicationContext(WeeklyDigestModule, {
    logger: new NestLoggerAdapter(),
    abortOnError: false,
  });
  const notifications = app.get(NotificationService);
  await connectDatabase();
  const queued = await notifications.queueWeeklyDigest();
  logger.info(`Queued ${queued} weekly digest email(s)`);
};

run()
  .catch((error: unknown) => {
    logger.error(`Weekly digest failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
