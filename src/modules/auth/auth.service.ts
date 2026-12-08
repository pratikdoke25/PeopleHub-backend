import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { UnauthorizedError } from '../../common/errors/app-error';
import { getDummyPasswordHash, verifyPassword } from '../../common/utils/password';
import { appConfig, type AppConfig } from '../../config/app.config';
import { MailService } from '../mail/mail.service';
import type { User } from '../users/entities/user.entity';
import { UserRepository } from '../users/user.repository';
import { UserService } from '../users/user.service';
import type { AuthSuccessResult, AuthTokens, LoginResult, RefreshTokenClaims } from './auth.types';
import type { LoginDto, RegisterDto, ResendOtpDto, VerifyOtpDto } from './dto/auth.dto';
import type { RefreshToken } from './entities/refresh-token.entity';
import { OtpService } from './otp.service';
import { RefreshTokenRepository, type NewRefreshToken } from './refresh-token.repository';
import { TokenService } from './token.service';

/** Authentication and session (refresh token) rules. Returns models, not response payloads. */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly userAccounts: UserService,
    private readonly tokens: TokenService,
    private readonly mail: MailService,
    private readonly otp: OtpService,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {}

  /** Creates a new account with the default `user` role. */
  public async register(input: RegisterDto): Promise<User> {
    return this.userAccounts.createUser({ ...input, role: 'user' });
  }

  /**
   * Verifies credentials. When 2FA is active (default), generates a 6-digit OTP,
   * sends it to the user via Mailpit, and returns an MFA challenge with a temporary token.
   */
  public async login({ email, password }: LoginDto): Promise<LoginResult> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    // Always run a bcrypt comparison, even for unknown emails, so response timing doesn't
    // reveal which emails are registered.
    const passwordHash = user?.passwordHash ?? (await getDummyPasswordHash());
    const passwordMatches = await verifyPassword(password, passwordHash);

    if (!user || !passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (this.config.MFA_ENABLED) {
      const { tempToken, otp, expiresIn } = await this.otp.createOtp(user.id);
      await this.mail.sendOtpEmail({
        to: user.email,
        name: user.name,
        otp,
        expiresInSeconds: expiresIn,
      });

      return {
        mfaRequired: true,
        tempToken,
        expiresIn,
      };
    }

    return { mfaRequired: false, ...(await this.createSession(user)) };
  }

  /**
   * Verifies the 6-digit OTP code and issues full access and refresh tokens.
   */
  public async verifyOtp({ tempToken, otp }: VerifyOtpDto): Promise<AuthSuccessResult> {
    const userId = await this.otp.verifyOtp(tempToken, otp);
    const user = await this.users.findById(userId);

    if (!user) {
      throw new UnauthorizedError('User no longer exists');
    }

    return this.createSession(user);
  }

  /**
   * Starts a new session (refresh token family) for an already-authenticated user and issues
   * tokens. Shared by password login, OTP verification and SSO.
   */
  public async createSession(user: User): Promise<AuthSuccessResult> {
    const refreshToken = this.createRefreshToken(user.id, randomUUID());
    await this.refreshTokens.create(refreshToken.record);

    return { user, tokens: this.buildTokens(user, refreshToken.token) };
  }

  /** Signs the user out everywhere by revoking all of their sessions. */
  public async endAllSessions(userId: string): Promise<void> {
    await this.refreshTokens.revokeAllForUser(userId);
  }

  /**
   * Re-sends a fresh 6-digit OTP code to the user's email via Mailpit.
   */
  public async resendOtp({ tempToken }: ResendOtpDto): Promise<{ expiresIn: number }> {
    const { otp, expiresIn, userId } = await this.otp.resendOtp(tempToken);
    const user = await this.users.findById(userId);

    if (!user) {
      throw new UnauthorizedError('User no longer exists');
    }

    await this.mail.sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
      expiresInSeconds: expiresIn,
    });

    return { expiresIn };
  }

  public async getCurrentUser(userId: string): Promise<User> {
    const user = await this.users.findById(userId);
    if (!user) {
      // The token is valid but the account has since been deleted.
      throw new UnauthorizedError('User no longer exists');
    }
    return user;
  }

  /**
   * Refresh token rotation: the presented token is revoked and replaced by a new one in the same
   * family. Presenting a token that was already rotated or revoked revokes the whole family, which
   * logs out both the legitimate user and anyone who stole the token.
   */
  public async refresh(refreshToken: string): Promise<AuthTokens> {
    const claims = this.tokens.verifyRefreshToken(refreshToken);
    const stored = await this.findStoredToken(refreshToken, claims);

    if (stored.revokedAt) {
      await this.refreshTokens.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    const user = await this.users.findById(stored.userId);
    if (!user) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    const next = this.createRefreshToken(user.id, stored.familyId);
    const rotated = await this.refreshTokens.rotate(stored.id, next.record);
    if (!rotated) {
      // A concurrent request already rotated this token: treat it as reuse.
      await this.refreshTokens.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    return this.buildTokens(user, next.token);
  }

  /** Revokes the session the refresh token belongs to. Idempotent for already-revoked sessions. */
  public async logout(refreshToken: string): Promise<void> {
    const claims = this.tokens.verifyRefreshToken(refreshToken, { ignoreExpiration: true });
    const stored = await this.findStoredToken(refreshToken, claims);
    await this.refreshTokens.revokeFamily(stored.familyId);
  }

  private async findStoredToken(token: string, claims: RefreshTokenClaims): Promise<RefreshToken> {
    const stored = await this.refreshTokens.findById(claims.tokenId);
    if (
      !stored ||
      stored.userId !== claims.userId ||
      stored.familyId !== claims.familyId ||
      !this.tokens.tokenMatchesHash(token, stored.tokenHash)
    ) {
      throw new UnauthorizedError('Invalid refresh token');
    }
    return stored;
  }

  private createRefreshToken(
    userId: string,
    familyId: string,
  ): { token: string; record: NewRefreshToken } {
    const tokenId = randomUUID();
    const token = this.tokens.signRefreshToken({ userId, tokenId, familyId });
    return {
      token,
      record: {
        id: tokenId,
        userId,
        familyId,
        tokenHash: this.tokens.hashToken(token),
        expiresAt: new Date(Date.now() + this.config.JWT_REFRESH_EXPIRES_IN * 1000),
      },
    };
  }

  private buildTokens(user: User, refreshToken: string): AuthTokens {
    return {
      tokenType: 'Bearer',
      accessToken: this.tokens.signAccessToken({
        id: user.id,
        role: user.role,
        organizationId: user.organizationId ?? null,
      }),
      accessTokenExpiresIn: this.config.JWT_ACCESS_EXPIRES_IN,
      refreshToken,
      refreshTokenExpiresIn: this.config.JWT_REFRESH_EXPIRES_IN,
    };
  }
}
