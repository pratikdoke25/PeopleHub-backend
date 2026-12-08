import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { logger } from '../common/logger/logger';
import { NestLoggerAdapter } from '../common/logger/nest-logger.adapter';
import { AppConfigModule } from '../config/config.module';
import { closeDatabase, connectDatabase } from '../database';
import { DatabaseModule } from '../database/database.module';
import { passwordSchema, userEmailSchema, userNameSchema } from '../modules/users/dto/user.dto';
import { UserRepository } from '../modules/users/user.repository';
import { UserService } from '../modules/users/user.service';

/**
 * Creates the first admin account, or promotes an existing user to admin.
 *
 *   ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='...' ADMIN_NAME='Admin' npm run db:create-admin
 *
 * In the production image: `node dist/scripts/create-admin.js` with the same variables.
 */
const inputSchema = z.object({
  ADMIN_EMAIL: userEmailSchema,
  ADMIN_PASSWORD: passwordSchema.optional(),
  ADMIN_NAME: userNameSchema.default('Administrator'),
});

/** Only what this script needs (not the whole AppModule, which also starts Redis clients). */
@Module({
  imports: [AppConfigModule, DatabaseModule],
  providers: [UserRepository, UserService],
})
class CreateAdminModule {}

const run = async (): Promise<void> => {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name } = parsed.data;

  const app = await NestFactory.createApplicationContext(CreateAdminModule, {
    logger: new NestLoggerAdapter(),
    abortOnError: false,
  });
  const userRepository = app.get(UserRepository);
  const userService = app.get(UserService);

  await connectDatabase();

  const existing = await userRepository.findByEmail(email);
  if (existing) {
    await userRepository.update(existing.id, { role: 'admin' });
    logger.info(`✅ Promoted existing user ${email} to admin`);
    return;
  }

  if (!password) {
    throw new Error('ADMIN_PASSWORD is required when creating a new admin user');
  }
  await userService.createUser({ name, email, password, role: 'admin' });
  logger.info(`✅ Created admin user ${email}`);
};

run()
  .catch((error: unknown) => {
    logger.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
