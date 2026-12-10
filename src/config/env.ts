import dotenv from 'dotenv';
import { z } from 'zod';
import { DURATION_PATTERN, parseDuration } from '../common/utils/duration';

dotenv.config();

/** Duration like `900`, `15m`, `12h` or `7d`, converted to seconds. */
const duration = (defaultValue: string) =>
  z
    .string()
    .regex(DURATION_PATTERN, 'Must be a duration like 900, 30s, 15m, 12h or 7d')
    .default(defaultValue)
    .transform(parseDuration)
    .pipe(z.number().positive());

const jwtSecret = (name: string) =>
  z.string().min(32, `${name} must be at least 32 characters long`);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z
      .string()
      .default('5000')
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().positive().max(65535)),
    HOST: z.string().default('0.0.0.0'),
    CORS_ORIGIN: z.string().default('*'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    SWAGGER_ENABLED: z.enum(['true', 'false']).optional(),

    // Database (not required in tests, which use an in-process database)
    DATABASE_URL: z.string().min(1).optional(),
    /** Log every SQL query TypeORM runs (development aid; noisy). */
    DB_LOGGING: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),

    // Authentication
    JWT_ACCESS_SECRET: jwtSecret('JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: jwtSecret('JWT_REFRESH_SECRET'),
    JWT_ACCESS_EXPIRES_IN: duration('15m'),
    JWT_REFRESH_EXPIRES_IN: duration('7d'),
    JWT_SESSION_EXPIRES_IN: duration('8h'),
    JWT_REMEMBER_SESSION_EXPIRES_IN: duration('7d'),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    MFA_ENCRYPTION_KEY: z.string().min(16).optional(),
    STORAGE_ROOT: z.string().default('./storage'),
    APP_URL: z.string().default('http://localhost:5000'),

    // Redis
    REDIS_URL: z.string().default('redis://localhost:6379/1'),

    // SMTP / Mailpit configuration
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().default('PeopleHub <no-reply@peoplehub.local>'),

    // 2FA / OTP Configuration
    MFA_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    OTP_EXPIRES_IN: duration('5m'),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),

    // Single sign-on (OpenID Connect, e.g. Keycloak). Off unless SSO_ENABLED=true.
    SSO_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    /** Issuer URL, e.g. http://localhost:8080/realms/peoplehub for a Keycloak realm. */
    SSO_ISSUER_URL: z.url().optional(),
    SSO_CLIENT_ID: z.string().min(1).optional(),
    SSO_CLIENT_SECRET: z.string().min(1).optional(),
    /** This API's callback URL, registered as a redirect URI in the identity provider. */
    SSO_REDIRECT_URI: z.url().optional(),
    /** Frontend page that receives `?code=` (or `?error=`) after SSO sign-in. */
    SSO_FRONTEND_CALLBACK_URL: z.url().optional(),
    /** Where the identity provider sends the browser after SSO logout. */
    SSO_POST_LOGOUT_REDIRECT_URI: z.url().optional(),
    /** Create a PeopleHub account (role `user`) on first SSO sign-in when none exists. */
    SSO_AUTO_REGISTER: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  })
  .superRefine((vars, ctx) => {
    if (vars.NODE_ENV !== 'test' && !vars.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'DATABASE_URL is required' });
    }
    if (vars.JWT_ACCESS_SECRET === vars.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET',
      });
    }
    if (vars.SSO_ENABLED) {
      const required = [
        'SSO_ISSUER_URL',
        'SSO_CLIENT_ID',
        'SSO_CLIENT_SECRET',
        'SSO_REDIRECT_URI',
        'SSO_FRONTEND_CALLBACK_URL',
      ] as const;
      for (const key of required) {
        if (!vars[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: `${key} is required for SSO` });
        }
      }
      // Codes and tokens pass through these URLs, so they must be encrypted in production.
      const httpsOnly = [
        'SSO_ISSUER_URL',
        'SSO_REDIRECT_URI',
        'SSO_FRONTEND_CALLBACK_URL',
      ] as const;
      for (const key of httpsOnly) {
        if (vars.NODE_ENV === 'production' && vars[key]?.startsWith('http:')) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} must use https in production`,
          });
        }
      }
    }
  })
  .transform((vars) => ({
    ...vars,
    // Swagger UI is on by default everywhere except production; set SWAGGER_ENABLED to override.
    SWAGGER_ENABLED:
      vars.SWAGGER_ENABLED === undefined
        ? vars.NODE_ENV !== 'production'
        : vars.SWAGGER_ENABLED === 'true',
  }));

const parseEnv = () => {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    console.error('❌ Invalid environment variables:');
    console.error(JSON.stringify(parsed.error.format(), null, 2));
    process.exit(1);
  }

  return parsed.data;
};

export const env = parseEnv();
export type EnvConfig = z.infer<typeof envSchema>;
