import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { appConfig } from './app.config';

/**
 * Registers the application configuration globally.
 *
 * `.env` is loaded and validated by `env.ts` (dotenv + Zod), which also serves code that runs
 * outside NestJS (the TypeORM CLI and the migration script), so NestJS doesn't read it again.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [appConfig] })],
})
export class AppConfigModule {}
