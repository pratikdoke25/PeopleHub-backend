import { Inject, Injectable } from '@nestjs/common';
import * as oidc from 'openid-client';
import { UnauthorizedError } from '../../common/errors/app-error';
import { OIDC_SETTINGS } from './sso.constants';

/** Values that tie the identity provider's callback to the login request that started it. */
export interface OidcLoginChecks {
  state: string;
  nonce: string;
  codeVerifier: string;
}

/** Who the identity provider says the user is. */
export interface SsoProfile {
  subject: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
}

/** Identity provider connection settings (from the SSO_* environment variables; see SsoModule). */
export interface OidcSettings {
  issuerUrl?: string;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  postLogoutRedirectUri?: string;
}

/**
 * Thin wrapper around `openid-client` for the OpenID Connect Authorization Code flow with PKCE.
 * Works with any OIDC provider (Keycloak, Microsoft Entra ID, Google, Okta, Auth0, ...).
 */
@Injectable()
export class OidcService {
  private config?: Promise<oidc.Configuration>;

  constructor(@Inject(OIDC_SETTINGS) private readonly settings: OidcSettings) {}

  /** Builds the provider's login URL, plus the checks to verify when the user comes back. */
  public async createLoginRequest(): Promise<{ url: string; checks: OidcLoginChecks }> {
    const config = await this.getConfig();
    const checks = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      codeVerifier: oidc.randomPKCECodeVerifier(),
    };

    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: this.setting('redirectUri'),
      scope: 'openid email profile',
      state: checks.state,
      nonce: checks.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(checks.codeVerifier),
      code_challenge_method: 'S256',
    });
    return { url: url.href, checks };
  }

  /**
   * Validates the provider's callback (state, PKCE, ID token signature, issuer, audience, expiry
   * and nonce), exchanges the code for tokens and returns the user's profile.
   */
  public async completeLogin(callbackQuery: string, checks: OidcLoginChecks): Promise<SsoProfile> {
    const config = await this.getConfig();
    // Rebuilt from the configured redirect URI (not the request's host), so it matches what
    // was sent to the provider even behind a proxy or inside Docker.
    const callbackUrl = new URL(this.setting('redirectUri'));
    callbackUrl.search = callbackQuery;

    const tokens = await oidc
      .authorizationCodeGrant(config, callbackUrl, {
        expectedState: checks.state,
        expectedNonce: checks.nonce,
        pkceCodeVerifier: checks.codeVerifier,
        idTokenExpected: true,
      })
      .catch((error: unknown) => {
        // An error the provider sent back in the redirect, e.g. the user cancelled sign-in.
        if (error instanceof oidc.AuthorizationResponseError) {
          throw new UnauthorizedError(
            error.error === 'access_denied'
              ? 'Sign-in was cancelled.'
              : 'The identity provider could not sign you in. Please try again.',
          );
        }
        throw error;
      });
    const subject = tokens.claims()!.sub;
    const profile = await oidc.fetchUserInfo(config, tokens.access_token, subject);

    return {
      subject,
      email: profile.email,
      emailVerified: profile.email_verified === true,
      name: profile.name ?? profile.preferred_username,
    };
  }

  /** The provider's logout URL, which ends the user's SSO session there too. */
  public async getLogoutUrl(): Promise<string> {
    const config = await this.getConfig();
    const redirect = this.settings.postLogoutRedirectUri;
    return oidc.buildEndSessionUrl(config, redirect ? { post_logout_redirect_uri: redirect } : {})
      .href;
  }

  /**
   * Fetches the provider's endpoints and signing keys on first use (so the API still starts
   * when the provider is down) and caches them. A failed attempt is retried on the next login.
   */
  private getConfig(): Promise<oidc.Configuration> {
    const issuer = new URL(this.setting('issuerUrl'));
    this.config ??= oidc
      .discovery(issuer, this.setting('clientId'), this.setting('clientSecret'), undefined, {
        execute: [
          // Also verify the ID token's signature against the provider's published keys, instead
          // of only trusting the TLS connection it arrived on (openid-client's default).
          oidc.enableNonRepudiationChecks,
          // Plain http is only accepted outside production (env validation enforces https).
          ...(issuer.protocol === 'http:' ? [oidc.allowInsecureRequests] : []),
        ],
      })
      .catch((error: unknown) => {
        this.config = undefined;
        throw error;
      });
    return this.config;
  }

  private setting(key: Exclude<keyof OidcSettings, 'postLogoutRedirectUri'>): string {
    const value = this.settings[key];
    if (!value) {
      throw new Error(`SSO setting "${key}" is not configured`);
    }
    return value;
  }
}
