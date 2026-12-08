import { defineConfig } from 'vitest/config';
import path from 'path';
import swc from 'unplugin-swc';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Fixed values so tests never depend on the local .env (dotenv doesn't override these).
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-access-secret-that-is-at-least-32-chars',
      JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-at-least-32-chars',
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      // Minimum cost factor keeps password hashing fast in tests.
      BCRYPT_SALT_ROUNDS: '4',
      // SSO routes are mounted; tests stub the calls to the identity provider.
      SSO_ENABLED: 'true',
      SSO_ISSUER_URL: 'https://sso.test/realms/peoplehub',
      SSO_CLIENT_ID: 'peoplehub-api',
      SSO_CLIENT_SECRET: 'test-client-secret',
      SSO_REDIRECT_URI: 'http://localhost:5000/api/v1/auth/sso/callback',
      SSO_FRONTEND_CALLBACK_URL: 'http://localhost:5173/sso/callback',
      SSO_POST_LOGOUT_REDIRECT_URI: 'http://localhost:5173/login',
    },
  },
  plugins: [
    // NestJS resolves constructor dependencies from decorator metadata, which Vite's built-in
    // TypeScript transform doesn't emit; SWC does (settings are read from tsconfig.json).
    swc.vite({ module: { type: 'es6' } }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
