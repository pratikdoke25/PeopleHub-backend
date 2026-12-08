import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../common/errors/app-error';
import { AuthService } from '../auth/auth.service';
import type { AuthSuccessResult } from '../auth/auth.types';
import type { User } from '../users/entities/user.entity';
import { UserRepository } from '../users/user.repository';
import { OidcService, type OidcLoginChecks, type SsoProfile } from './oidc.service';
import { OneTimeStore } from './one-time-store.service';
import { SSO_OPTIONS } from './sso.constants';

/** How long the user has to complete sign-in at the identity provider. */
export const SSO_LOGIN_TTL_SECONDS = 10 * 60;
/** How long the frontend has to exchange the one-time code for tokens. */
const EXCHANGE_CODE_TTL_SECONDS = 60;

/** What a one-time exchange code stands for. */
interface ExchangeGrant {
  userId: string;
  /** The login id of the browser that completed sign-in; only that browser can use the code. */
  loginId: string;
}

const randomId = (): string => randomBytes(32).toString('base64url');

export interface SsoOptions {
  /** Create an account on first SSO sign-in when no user has the verified email. */
  autoRegister: boolean;
}

/**
 * Single sign-on through an OpenID Connect provider (e.g. Keycloak):
 *
 * 1. `startLogin`  - creates a login attempt and returns the provider's login URL.
 * 2. `finishLogin` - verifies the provider's callback, finds or creates the PeopleHub user and
 *                    returns a short-lived, single-use exchange code for the frontend.
 * 3. `exchangeCode` - trades that code for normal PeopleHub access/refresh tokens.
 *
 * After step 3 the user has an ordinary PeopleHub session: refresh, logout, roles and tenancy all
 * work exactly as for password logins. MFA for SSO users is enforced by the identity provider.
 */
@Injectable()
export class SsoService {
  constructor(
    private readonly oidc: OidcService,
    private readonly users: UserRepository,
    private readonly auth: AuthService,
    private readonly store: OneTimeStore,
    @Inject(SSO_OPTIONS) private readonly options: SsoOptions,
  ) {}

  /** Returns the provider login URL and the id of this login attempt (kept in a browser cookie). */
  public async startLogin(): Promise<{ authorizationUrl: string; loginId: string }> {
    const { url, checks } = await this.oidc.createLoginRequest();
    const loginId = randomId();
    await this.store.set(`sso:login:${loginId}`, JSON.stringify(checks), SSO_LOGIN_TTL_SECONDS);
    return { authorizationUrl: url, loginId };
  }

  /**
   * Completes sign-in from the provider's callback. `loginId` comes from the cookie set by
   * `startLogin`, which proves the callback belongs to a login started in this same browser.
   */
  public async finishLogin(callbackQuery: string, loginId: string | undefined): Promise<string> {
    const saved = loginId ? await this.store.take(`sso:login:${loginId}`) : null;
    if (!loginId || !saved) {
      throw new BadRequestError('Your sign-in attempt expired or is invalid. Please try again.');
    }

    const profile = await this.oidc.completeLogin(
      callbackQuery,
      JSON.parse(saved) as OidcLoginChecks,
    );
    const user = await this.findOrCreateUser(profile);

    const code = randomId();
    const grant: ExchangeGrant = { userId: user.id, loginId };
    await this.store.set(`sso:code:${code}`, JSON.stringify(grant), EXCHANGE_CODE_TTL_SECONDS);
    return code;
  }

  /**
   * Trades a one-time code from `finishLogin` for a PeopleHub session. The code only works with the
   * `loginId` of the browser that signed in, so a code obtained elsewhere (e.g. an attacker's own,
   * planted in a link to sign the victim into the attacker's account) is useless.
   */
  public async exchangeCode(code: string, loginId: string | undefined): Promise<AuthSuccessResult> {
    const saved = await this.store.take(`sso:code:${code}`);
    const grant = saved ? (JSON.parse(saved) as ExchangeGrant) : null;
    const user =
      grant && loginId === grant.loginId ? await this.users.findById(grant.userId) : null;
    if (!user) {
      throw new UnauthorizedError('Invalid or expired SSO code');
    }
    return this.auth.createSession(user);
  }

  public getLogoutUrl(): Promise<string> {
    return this.oidc.getLogoutUrl();
  }

  /**
   * 1. A user already linked to this SSO account signs in.
   * 2. Otherwise an existing user with the same, provider-verified email is linked and becomes
   *    SSO-only (see below).
   * 3. Otherwise a new `user` account is created (when auto-registration is on).
   */
  private async findOrCreateUser(profile: SsoProfile): Promise<User> {
    const linked = await this.users.findBySsoSubject(profile.subject);
    if (linked) {
      return linked;
    }

    // Matching by an unverified email would let anyone who can set that email at the provider
    // take over the PeopleHub account, so it is required.
    if (!profile.email || !profile.emailVerified) {
      throw new ForbiddenError('Your SSO account has no verified email address');
    }
    const email = profile.email.trim().toLowerCase();

    const existing = await this.users.findByEmail(email);
    if (existing) {
      // PeopleHub doesn't verify the emails people register with, so whoever created this account
      // may not own the email. The provider-verified owner takes it over: the password is removed
      // and every existing session ends, so a squatter keeps no access.
      const linked = await this.users.linkSsoSubject(existing.id, profile.subject);
      if (!linked) {
        throw new ConflictError('This email is already linked to a different SSO account');
      }
      await this.auth.endAllSessions(linked.id);
      return linked;
    }

    if (!this.options.autoRegister) {
      throw new ForbiddenError(
        'No PeopleHub account exists for this email. Ask an administrator to invite you.',
      );
    }
    return this.users.create({
      name: (profile.name || email.split('@')[0]!).slice(0, 100),
      email,
      passwordHash: null,
      role: 'user',
      ssoSubject: profile.subject,
    });
  }
}
