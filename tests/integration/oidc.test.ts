import { randomNonce, randomPKCECodeVerifier } from 'openid-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OidcService } from '../../src/modules/sso/oidc.service';
import { AppError, UnauthorizedError } from '../../src/common/errors/app-error';
import {
  getFreePort,
  signInAtProvider,
  startTestProvider,
  TEST_ACCOUNT,
  type TestProvider,
} from '../helpers/oidcProvider';

/**
 * OidcService (openid-client) against a real OpenID Connect provider, so the protocol's security
 * checks are exercised rather than stubbed. A rejection that is not an AppError is shown to the
 * user as a generic failure and logged by the SSO controller.
 */
describe('OIDC protocol checks (OidcService + real provider)', () => {
  let provider: TestProvider;
  let oidc: OidcService;

  beforeAll(async () => {
    provider = await startTestProvider();
    oidc = new OidcService(provider.settings);
  });

  afterAll(() => provider.close());

  /** Starts a login and completes it at the provider. */
  const signIn = async (service = oidc) => {
    const { url, checks } = await service.createLoginRequest();
    return { checks, callbackQuery: await signInAtProvider(url) };
  };

  it('should sign in with PKCE, state and nonce and return the verified profile', async () => {
    const { url, checks } = await oidc.createLoginRequest();
    const params = new URL(url).searchParams;
    expect(params.get('redirect_uri')).toBe(provider.settings.redirectUri);
    expect(params.get('scope')).toBe('openid email profile');
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('code_challenge')).not.toBe(checks.codeVerifier);
    expect(params.get('state')).toBe(checks.state);
    expect(params.get('nonce')).toBe(checks.nonce);
    expect(url).not.toContain(checks.codeVerifier); // the verifier never leaves the server

    const profile = await oidc.completeLogin(await signInAtProvider(url), checks);

    expect(profile).toEqual({
      subject: TEST_ACCOUNT.id,
      email: 'Jane.SSO@Example.com',
      emailVerified: true,
      name: 'Jane SSO',
    });
  });

  it('should reject a callback whose state does not match the login (CSRF)', async () => {
    const { checks, callbackQuery } = await signIn();

    const result = oidc.completeLogin(callbackQuery, { ...checks, state: 'another-login' });

    await expect(result).rejects.toThrow();
    await expect(result).rejects.not.toBeInstanceOf(AppError);
  });

  it('should reject a stolen code redeemed without the matching PKCE verifier', async () => {
    const { checks, callbackQuery } = await signIn();

    await expect(
      oidc.completeLogin(callbackQuery, { ...checks, codeVerifier: randomPKCECodeVerifier() }),
    ).rejects.toThrow();
  });

  it('should reject an ID token whose nonce belongs to another login (token replay)', async () => {
    const { checks, callbackQuery } = await signIn();

    await expect(
      oidc.completeLogin(callbackQuery, { ...checks, nonce: randomNonce() }),
    ).rejects.toThrow();
  });

  it('should accept each authorization code only once', async () => {
    const { checks, callbackQuery } = await signIn();
    await oidc.completeLogin(callbackQuery, checks);

    await expect(oidc.completeLogin(callbackQuery, checks)).rejects.toThrow();
  });

  it('should reject a client with the wrong secret', async () => {
    const wrongSecret = new OidcService({ ...provider.settings, clientSecret: 'wrong-secret' });
    const { checks, callbackQuery } = await signIn(wrongSecret);

    await expect(wrongSecret.completeLogin(callbackQuery, checks)).rejects.toThrow();
  });

  it('should turn a cancelled sign-in into a user-facing message', async () => {
    const { url, checks } = await oidc.createLoginRequest();
    const callbackQuery = await signInAtProvider(url, { cancel: true });
    expect(new URLSearchParams(callbackQuery).get('error')).toBe('access_denied');

    const result = oidc.completeLogin(callbackQuery, checks);

    await expect(result).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(result).rejects.toThrow('Sign-in was cancelled.');
  });

  it("should build the provider's logout URL", async () => {
    const url = new URL(await oidc.getLogoutUrl());

    expect(`${url.origin}${url.pathname}`).toBe(`${provider.issuerUrl}/session/end`);
    expect(url.searchParams.get('client_id')).toBe(provider.settings.clientId);
    expect(url.searchParams.get('post_logout_redirect_uri')).toBe(
      provider.settings.postLogoutRedirectUri,
    );
  });

  it('should retry discovery after the provider was unreachable', async () => {
    const port = await getFreePort();
    const service = new OidcService({
      ...provider.settings,
      issuerUrl: `http://127.0.0.1:${port}`,
    });
    await expect(service.createLoginRequest()).rejects.toThrow();

    const lateProvider = await startTestProvider(port);
    try {
      const { url } = await service.createLoginRequest();
      expect(url.startsWith(lateProvider.issuerUrl)).toBe(true);
    } finally {
      await lateProvider.close();
    }
  });
});
