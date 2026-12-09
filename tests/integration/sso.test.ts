import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedError } from '../../src/common/errors/app-error';
import { logger } from '../../src/common/logger/logger';
import { hashPassword } from '../../src/common/utils/password';
import { AuthService } from '../../src/modules/auth/auth.service';
import { OidcService, type SsoProfile } from '../../src/modules/sso/oidc.service';
import { OneTimeStore } from '../../src/modules/sso/one-time-store.service';
import { SsoService } from '../../src/modules/sso/sso.service';
import { UserRepository } from '../../src/modules/users/user.repository';
import { app, nestApp } from '../helpers/app';
import { setupTestDatabase } from '../helpers/db';

const userRepository = nestApp.get(UserRepository);
const authService = nestApp.get(AuthService);
const oidcService = nestApp.get(OidcService);
const oneTimeStore = nestApp.get(OneTimeStore);

setupTestDatabase();

const PROVIDER_LOGIN_URL = 'https://sso.test/realms/peoplehub/protocol/openid-connect/auth?x=1';
const PROVIDER_LOGOUT_URL = 'https://sso.test/realms/peoplehub/protocol/openid-connect/logout';
const FRONTEND_CALLBACK = 'http://localhost:5173/sso/callback';
const CHECKS = { state: 'state-1', nonce: 'nonce-1', codeVerifier: 'verifier-1' };

const janeProfile: SsoProfile = {
  subject: 'keycloak-user-1',
  email: 'Jane.SSO@Example.com',
  emailVerified: true,
  name: 'Jane SSO',
};

/** Stubs what the identity provider would say about the user signing in. */
const providerReturns = (profile: SsoProfile) =>
  vi.spyOn(oidcService, 'completeLogin').mockResolvedValue(profile);

const cookieHeader = (setCookie: string[] | string | undefined): string =>
  ([] as string[])
    .concat(setCookie ?? [])
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

/**
 * The browser part of SSO: /sso/login, then the provider redirecting back to /sso/callback.
 * Returns the frontend redirect and the browser's login cookie (needed for the exchange).
 */
const signInAtProvider = async () => {
  const start = await request(app).get('/api/v1/auth/sso/login');
  const cookie = cookieHeader(start.headers['set-cookie']);
  const callback = await request(app)
    .get('/api/v1/auth/sso/callback?code=provider-code&state=state-1')
    .set('Cookie', cookie);
  const redirect = new URL(callback.headers.location!);
  return { start, callback, redirect, cookie, code: redirect.searchParams.get('code') };
};

/** The frontend's exchange call; `cookie` is the browser's cookies (sent with credentials). */
const exchange = (code: unknown, cookie = '') =>
  request(app).post('/api/v1/auth/sso/exchange').set('Cookie', cookie).send({ code });

/** Full SSO sign-in; returns the exchange response (user + tokens). */
const signInWithSso = async () => {
  const { code, cookie } = await signInAtProvider();
  return exchange(code, cookie);
};

describe('SSO API Integration Tests (/api/v1/auth/sso)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(oidcService, 'createLoginRequest').mockResolvedValue({
      url: PROVIDER_LOGIN_URL,
      checks: CHECKS,
    });
    vi.spyOn(oidcService, 'getLogoutUrl').mockResolvedValue(PROVIDER_LOGOUT_URL);
    providerReturns(janeProfile);
  });

  describe('GET /login', () => {
    it('should redirect to the provider and set a short-lived, HttpOnly, Lax login cookie', async () => {
      const response = await request(app).get('/api/v1/auth/sso/login');

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe(PROVIDER_LOGIN_URL);
      const [cookie] = response.headers['set-cookie'] as unknown as string[];
      expect(cookie).toMatch(/^peoplehub_sso_login=[\w-]{43};/);
      expect(cookie).toContain('Max-Age=600');
      // Only sent to the SSO routes (derived from SSO_REDIRECT_URI).
      expect(cookie).toContain('Path=/api/v1/auth/sso;');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('should send the browser back to the frontend when the provider is unreachable', async () => {
      const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      vi.spyOn(oidcService, 'createLoginRequest').mockRejectedValue(new Error('ECONNREFUSED'));

      const response = await request(app).get('/api/v1/auth/sso/login');

      expect(response.status).toBe(302);
      expect(new URL(response.headers.location!).searchParams.get('error')).toBe(
        'Single sign-on is unavailable right now. Please try again.',
      );
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(logged).toHaveBeenCalled();
    });
  });

  describe('full sign-in flow', () => {
    it('should create an account on first sign-in and return normal PeopleHub tokens', async () => {
      const { callback, redirect, code, cookie } = await signInAtProvider();

      expect(callback.status).toBe(302);
      expect(`${redirect.origin}${redirect.pathname}`).toBe(FRONTEND_CALLBACK);
      expect(redirect.searchParams.get('code')).toMatch(/^[\w-]{43}$/);
      expect(oidcService.completeLogin).toHaveBeenCalledWith(
        '?code=provider-code&state=state-1',
        CHECKS,
      );

      const response = await exchange(code, cookie);

      expect(response.status).toBe(200);
      expect(response.body.data.user).toMatchObject({
        name: 'Jane SSO',
        email: 'jane.sso@example.com',
        role: 'user',
      });
      expect(response.body.data.user).not.toHaveProperty('ssoSubject');
      const me = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${response.body.data.tokens.accessToken}`);
      expect(me.status).toBe(200);

      const stored = await userRepository.findByEmail('jane.sso@example.com');
      expect(stored).toMatchObject({ ssoSubject: 'keycloak-user-1', passwordHash: null });
    });

    it('should sign the same person into the same account next time', async () => {
      const first = await signInWithSso();
      const second = await signInWithSso();

      expect(second.status).toBe(200);
      expect(second.body.data.user.id).toBe(first.body.data.user.id);
      expect((await userRepository.findPage()).total).toBe(1);
    });

    it('should issue a refresh token that rotates like any other session', async () => {
      const { body } = await signInWithSso();

      const refreshed = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: body.data.tokens.refreshToken });

      expect(refreshed.status).toBe(200);
    });

    it('should not let an SSO-only account sign in with a password', async () => {
      await signInWithSso();

      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'jane.sso@example.com', password: 'S3cure-Passw0rd' });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid email or password');
    });
  });

  describe('account linking', () => {
    it('should link an existing account that has the same verified email', async () => {
      const existing = await userRepository.create({
        name: 'Jane Local',
        email: 'jane.sso@example.com',
        passwordHash: await hashPassword('S3cure-Passw0rd'),
        role: 'manager',
      });

      const response = await signInWithSso();

      expect(response.body.data.user).toMatchObject({ id: existing.id, role: 'manager' });
      const stored = await userRepository.findById(existing.id);
      expect(stored?.ssoSubject).toBe('keycloak-user-1');
    });

    it('should lock out whoever registered the email before the verified owner linked it', async () => {
      // Someone registers the victim's email in PeopleHub (emails aren't verified at registration)
      // and holds a session, before the real owner signs in with SSO for the first time.
      const squatter = await userRepository.create({
        name: 'Squatter',
        email: 'jane.sso@example.com',
        passwordHash: await hashPassword('Squatter-Passw0rd'),
        role: 'user',
      });
      const squatterSession = await authService.createSession(squatter);

      expect((await signInWithSso()).status).toBe(200);

      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: squatterSession.tokens.refreshToken });
      expect(refresh.status).toBe(401);
      const passwordLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'jane.sso@example.com', password: 'Squatter-Passw0rd' });
      expect(passwordLogin.status).toBe(401);
      expect((await userRepository.findById(squatter.id))?.passwordHash).toBeNull();
    });

    it('should link an account only once, even when two links race', async () => {
      const existing = await userRepository.create({
        name: 'Jane Local',
        email: 'jane.sso@example.com',
        passwordHash: null,
        role: 'user',
      });

      const [first, second] = await Promise.all([
        userRepository.linkSsoSubject(existing.id, 'subject-a'),
        userRepository.linkSsoSubject(existing.id, 'subject-b'),
      ]);

      expect([first, second].filter(Boolean)).toHaveLength(1);
    });

    it('should refuse an email the provider has not verified', async () => {
      providerReturns({ ...janeProfile, emailVerified: false });

      const { redirect } = await signInAtProvider();

      expect(redirect.searchParams.get('error')).toBe(
        'Your SSO account has no verified email address',
      );
      expect(redirect.searchParams.has('code')).toBe(false);
      expect((await userRepository.findPage()).total).toBe(0);
    });

    it('should refuse an email already linked to a different SSO account', async () => {
      await signInWithSso();
      providerReturns({ ...janeProfile, subject: 'someone-else' });

      const { redirect } = await signInAtProvider();

      expect(redirect.searchParams.get('error')).toBe(
        'This email is already linked to a different SSO account',
      );
    });

    it('should sign in a linked user even if the provider no longer verifies the email', async () => {
      const first = await signInWithSso();
      providerReturns({ ...janeProfile, email: 'changed@example.com', emailVerified: false });

      const second = await signInWithSso();

      expect(second.status).toBe(200);
      expect(second.body.data.user.id).toBe(first.body.data.user.id);
    });

    it('should not create accounts when auto-registration is off', async () => {
      const sso = new SsoService(oidcService, userRepository, authService, oneTimeStore, {
        autoRegister: false,
      });
      const { loginId } = await sso.startLogin();

      await expect(sso.finishLogin('?code=c&state=s', loginId)).rejects.toThrow(
        'No PeopleHub account exists for this email',
      );
      expect((await userRepository.findPage()).total).toBe(0);
    });
  });

  describe('GET /callback security', () => {
    it('should reject a callback without the login cookie (login CSRF)', async () => {
      const response = await request(app).get('/api/v1/auth/sso/callback?code=x&state=state-1');

      const redirect = new URL(response.headers.location!);
      expect(redirect.searchParams.get('error')).toContain('expired or is invalid');
      expect(oidcService.completeLogin).not.toHaveBeenCalled();
    });

    it('should accept each login cookie only once', async () => {
      const start = await request(app).get('/api/v1/auth/sso/login');
      const cookie = cookieHeader(start.headers['set-cookie']);
      const callback = () =>
        request(app).get('/api/v1/auth/sso/callback?code=x&state=state-1').set('Cookie', cookie);

      await callback();
      const replay = new URL((await callback()).headers.location!);

      expect(replay.searchParams.get('error')).toContain('expired or is invalid');
    });

    it('should show the reason, without logging an error, when the user cancels at the provider', async () => {
      const logged = vi.spyOn(logger, 'error');
      vi.spyOn(oidcService, 'completeLogin').mockRejectedValue(
        new UnauthorizedError('Sign-in was cancelled.'),
      );

      const { redirect } = await signInAtProvider();

      expect(redirect.searchParams.get('error')).toBe('Sign-in was cancelled.');
      expect(logged).not.toHaveBeenCalled();
    });

    it('should clear the login cookie and show a generic error when the provider fails', async () => {
      const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      vi.spyOn(oidcService, 'completeLogin').mockRejectedValue(new Error('state mismatch'));

      const { callback, redirect } = await signInAtProvider();

      expect(redirect.searchParams.get('error')).toBe('Single sign-on failed. Please try again.');
      expect(String(callback.headers['set-cookie'])).toContain('peoplehub_sso_login=;');
      expect(logged).toHaveBeenCalled();
    });
  });

  describe('POST /exchange', () => {
    it('should accept each code only once', async () => {
      const { code, cookie } = await signInAtProvider();

      expect((await exchange(code, cookie)).status).toBe(200);
      const replay = await exchange(code, cookie);

      expect(replay.status).toBe(401);
      expect(replay.body.message).toBe('Invalid or expired SSO code');
    });

    it('should let only one of two simultaneous exchanges of the same code succeed', async () => {
      const { code, cookie } = await signInAtProvider();

      const results = await Promise.all([exchange(code, cookie), exchange(code, cookie)]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    });

    it('should only accept the code from the browser that signed in (login CSRF)', async () => {
      // The attacker signs in with their own SSO account but doesn't follow the final redirect...
      const attacker = await signInAtProvider();
      // ...then plants their code in a link the victim opens, in the victim's own browser.
      const victim = await signInAtProvider();

      expect((await exchange(attacker.code, victim.cookie)).status).toBe(401);
      expect((await exchange(attacker.code)).status).toBe(401);
    });

    it('should clear the login cookie after the exchange', async () => {
      const { code, cookie } = await signInAtProvider();

      const response = await exchange(code, cookie);

      expect(String(response.headers['set-cookie'])).toContain('peoplehub_sso_login=;');
    });

    it('should reject the code if the user was deleted before the exchange', async () => {
      const { code, cookie } = await signInAtProvider();
      const user = await userRepository.findByEmail('jane.sso@example.com');
      await userRepository.delete(user!.id);

      const response = await exchange(code, cookie);

      expect(response.status).toBe(401);
    });

    it('should return 401 for an unknown code and 400 for a missing one', async () => {
      expect((await exchange('made-up-code')).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/sso/exchange').send({})).status).toBe(400);
    });
  });

  describe('GET /logout', () => {
    it('should redirect to the provider logout page', async () => {
      const response = await request(app).get('/api/v1/auth/sso/logout');

      expect(response.status).toBe(302);
      expect(response.headers.location).toBe(PROVIDER_LOGOUT_URL);
    });

    it('should tell the user when the provider is unreachable instead of failing silently', async () => {
      vi.spyOn(logger, 'error').mockImplementation(() => undefined);
      vi.spyOn(oidcService, 'getLogoutUrl').mockRejectedValue(new Error('ECONNREFUSED'));

      const response = await request(app).get('/api/v1/auth/sso/logout');

      expect(response.status).toBe(302);
      expect(new URL(response.headers.location!).searchParams.get('error')).toBe(
        'Could not sign you out of single sign-on. Please try again.',
      );
    });
  });
});
