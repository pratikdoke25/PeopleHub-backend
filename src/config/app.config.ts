import { registerAs, type ConfigType } from '@nestjs/config';
import { env } from './env';

/**
 * The validated environment (see `env.ts`) as a NestJS configuration namespace, so providers get
 * it through dependency injection instead of importing it:
 *
 *   constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {}
 *
 * Unit tests can pass any object of this shape (usually `env` itself).
 */
export const appConfig = registerAs('app', () => env);

export type AppConfig = ConfigType<typeof appConfig>;
