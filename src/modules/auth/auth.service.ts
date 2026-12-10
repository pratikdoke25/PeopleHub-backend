import { Inject, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, IsNull } from 'typeorm';
import {
  BadRequestError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors/app-error';
import { decryptSecret, encryptSecret, randomToken, sha256Hex } from '../../common/utils/crypto';
import {
  getDummyPasswordHash,
  hashPassword,
  verifyPassword,
} from '../../common/utils/password';
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  verifyTotpCode,
} from '../../common/utils/totp';
import { appConfig, type AppConfig } from '../../config/app.config';
import { MailService } from '../mail/mail.service';
import { EmailMessage } from '../notifications/entities/email-message.entity';
import type { User } from '../users/entities/user.entity';
import { UserRepository } from '../users/user.repository';
import { UserService } from '../users/user.service';
import type { AuthSuccessResult, AuthTokens, LoginResult, RefreshTokenClaims } from './auth.types';
import type {
  LoginDto,
  MfaDisableDto,
  MfaVerifyDto,
  RegisterDto,
  ResendOtpDto,
  UpdateProfileDto,
  VerifyOtpDto,
} from './dto/auth.dto';
import { AuthSession } from './entities/auth-session.entity';
import { MfaChallenge } from './entities/mfa-challenge.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import type { RefreshToken } from './entities/refresh-token.entity';
import { OtpService } from './otp.service';
import { RefreshTokenRepository, type NewRefreshToken } from './refresh-token.repository';
import { TokenService } from './token.service';

export interface SessionClientMeta {
  userAgent?: string;
  ipAddress?: string;
  rememberMe?: boolean;
}

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const MFA_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MFA_MAX_ATTEMPTS = 5;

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
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  private get mfaKey(): string {
    return this.config.MFA_ENCRYPTION_KEY ?? this.config.JWT_ACCESS_SECRET;
  }

  /** Creates a new account with the default `user` role. */
  public async register(input: RegisterDto): Promise<User> {
    return this.userAccounts.createUser({ ...input, role: 'user' });
  }

  /**
   * Verifies credentials (by email or username).
   * - If the user has enrolled TOTP MFA (`user.mfaEnabled`), issues an `MfaChallenge`.
   * - Else if global `config.MFA_ENABLED` is true, issues a 6-digit email OTP.
   * - Otherwise creates a session and returns tokens immediately.
   */
  public async login(
    input: LoginDto,
    meta: SessionClientMeta = {},
  ): Promise<LoginResult> {
    const user = input.email
      ? await this.users.findByEmail(input.email.trim().toLowerCase())
      : await this.users.findByUsername(input.username!.trim());

    // Always run a bcrypt comparison, even for unknown accounts, so response timing doesn't
    // reveal which accounts exist.
    const passwordHash = user?.passwordHash ?? (await getDummyPasswordHash());
    const passwordMatches = await verifyPassword(input.password, passwordHash);

    if (!user || !passwordMatches || user.isActive === false) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.mfaEnabled && this.dataSource) {
      const challengeRepo = this.dataSource.getRepository(MfaChallenge);
      const challenge = await challengeRepo.save(
        challengeRepo.create({
          userId: user.id,
          expiresAt: new Date(Date.now() + MFA_CHALLENGE_TTL_MS),
          tokenVersion: user.tokenVersion ?? 0,
          rememberMe: Boolean(input.rememberMe),
          attempts: 0,
        }),
      );
      return {
        mfaRequired: true,
        tempToken: challenge.id,
        challengeId: challenge.id,
        mfaMethod: 'totp',
        expiresIn: Math.floor(MFA_CHALLENGE_TTL_MS / 1000),
      };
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

    return {
      mfaRequired: false,
      ...(await this.createSession(user, { ...meta, rememberMe: input.rememberMe })),
    };
  }

  /**
   * Verifies the 6-digit OTP code and issues full access and refresh tokens.
   */
  public async verifyOtp(
    { tempToken, otp }: VerifyOtpDto,
    meta: SessionClientMeta = {},
  ): Promise<AuthSuccessResult> {
    const userId = await this.otp.verifyOtp(tempToken, otp);
    const user = await this.users.findById(userId);

    if (!user || user.isActive === false) {
      throw new UnauthorizedError('User no longer exists');
    }

    return this.createSession(user, meta);
  }

  /**
   * Starts a new session (refresh token family + AuthSession row) for an authenticated user.
   */
  public async createSession(
    user: User,
    meta: SessionClientMeta = {},
  ): Promise<AuthSuccessResult> {
    const familyId = randomUUID();
    let sessionId: string | undefined;
    let tokenVersion: number | undefined;

    if (this.dataSource) {
      const ttlSeconds = meta.rememberMe
        ? this.config.JWT_REMEMBER_SESSION_EXPIRES_IN
        : this.config.JWT_SESSION_EXPIRES_IN;
      const sessionRepo = this.dataSource.getRepository(AuthSession);
      const session = await sessionRepo.save(
        sessionRepo.create({
          userId: user.id,
          expiresAt: new Date(Date.now() + ttlSeconds * 1000),
          userAgent: (meta.userAgent ?? '').slice(0, 250),
          ipAddress: meta.ipAddress ?? null,
          refreshJti: '',
        }),
      );
      sessionId = session.id;
      tokenVersion = user.tokenVersion ?? 0;

      const refreshToken = this.createRefreshToken(user.id, familyId, sessionId, tokenVersion);
      await this.refreshTokens.create(refreshToken.record);
      await sessionRepo.update({ id: session.id }, { refreshJti: refreshToken.record.id });
      await this.users.update(user.id, { lastLogin: new Date() });

      return {
        user,
        tokens: this.buildTokens(user, refreshToken.token, sessionId, tokenVersion),
      };
    }

    const refreshToken = this.createRefreshToken(user.id, familyId);
    await this.refreshTokens.create(refreshToken.record);
    return { user, tokens: this.buildTokens(user, refreshToken.token) };
  }

  /** Signs the user out everywhere by revoking all of their sessions and bumping tokenVersion. */
  public async endAllSessions(userId: string): Promise<void> {
    await this.refreshTokens.revokeAllForUser(userId);
    if (this.dataSource) {
      await this.dataSource
        .getRepository(AuthSession)
        .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
      const user = await this.users.findById(userId);
      if (user) {
        await this.users.update(userId, { tokenVersion: (user.tokenVersion ?? 0) + 1 });
      }
    }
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
    if (!user || user.isActive === false) {
      throw new UnauthorizedError('User no longer exists');
    }
    return user;
  }

  public async updateProfile(userId: string, input: UpdateProfileDto): Promise<User> {
    const existing = await this.getCurrentUser(userId);
    const updated = await this.users.update(existing.id, {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.displayName !== undefined && { displayName: input.displayName }),
      ...(input.name !== undefined &&
        input.displayName === undefined && { displayName: input.name }),
      ...(input.phone !== undefined && { phone: input.phone }),
    });
    if (!updated) {
      throw new UnauthorizedError('User no longer exists');
    }
    return updated;
  }

  public async listSessions(userId: string): Promise<AuthSession[]> {
    if (!this.dataSource) return [];
    return this.dataSource.getRepository(AuthSession).find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  public async revokeSession(userId: string, sessionId: string): Promise<void> {
    if (!this.dataSource) return;
    const repo = this.dataSource.getRepository(AuthSession);
    const session = await repo.findOne({ where: { id: sessionId, userId } });
    if (!session) {
      throw new NotFoundError(`Session with id '${sessionId}' not found`);
    }
    if (!session.revokedAt) {
      await repo.update({ id: session.id }, { revokedAt: new Date() });
    }
    if (session.refreshJti) {
      const rt = await this.refreshTokens.findById(session.refreshJti);
      if (rt) {
        await this.refreshTokens.revokeFamily(rt.familyId);
      }
    }
  }

  public async forgotPassword(email: string): Promise<void> {
    if (!this.dataSource) return;
    const normalized = email.trim().toLowerCase();
    const user = await this.users.findByEmail(normalized);
    if (!user || user.isActive === false) {
      return;
    }

    const rawToken = randomToken(32);
    const digest = sha256Hex(rawToken);
    const resetRepo = this.dataSource.getRepository(PasswordResetToken);
    await resetRepo.save(
      resetRepo.create({
        userId: user.id,
        digest,
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      }),
    );

    const resetLink = `${this.config.APP_URL}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const subject = 'Reset your PeopleHub password';
    const body = `Hello ${user.name},\n\nUse this token or link to reset your PeopleHub password:\nToken: ${rawToken}\nLink: ${resetLink}\n\nThis link expires in 30 minutes.`;

    const outboxRepo = this.dataSource.getRepository(EmailMessage);
    await outboxRepo.save(
      outboxRepo.create({
        recipient: user.email,
        subject,
        body,
        nextAttemptAt: new Date(),
      }),
    );

    await this.mail.sendEmail({
      to: user.email,
      subject,
      text: body,
    });
  }

  public async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    if (!this.dataSource) {
      throw new BadRequestError('Password reset is not available');
    }
    const digest = sha256Hex(rawToken);
    const resetRepo = this.dataSource.getRepository(PasswordResetToken);
    const record = await resetRepo.findOne({ where: { digest } });
    if (!record || record.usedAt !== null || record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Invalid or expired password reset token');
    }

    const user = await this.users.findById(record.userId);
    if (!user) {
      throw new BadRequestError('Invalid or expired password reset token');
    }

    const passwordHash = await hashPassword(newPassword);
    await this.dataSource.transaction(async (em) => {
      await em.getRepository(PasswordResetToken).update({ id: record.id }, { usedAt: new Date() });
      await em.getRepository(AuthSession).update(
        { userId: user.id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    });
    await this.users.update(user.id, {
      passwordHash,
      tokenVersion: (user.tokenVersion ?? 0) + 1,
    });
    await this.refreshTokens.revokeAllForUser(user.id);
  }

  public async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedError('Invalid credentials');
    }
    const matches = await verifyPassword(currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password is incorrect');
    }
    const passwordHash = await hashPassword(newPassword);
    await this.users.update(user.id, {
      passwordHash,
      tokenVersion: (user.tokenVersion ?? 0) + 1,
    });
    await this.endAllSessions(user.id);
  }

  public async setupMfa(userId: string): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.getCurrentUser(userId);
    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, this.mfaKey);
    await this.users.update(user.id, { mfaPendingSecret: encrypted });
    return {
      secret,
      otpauthUri: buildOtpAuthUri('PeopleHub', user.email, secret),
    };
  }

  public async confirmMfa(userId: string, code: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.getCurrentUser(userId);
    if (!user.mfaPendingSecret) {
      throw new BadRequestError('MFA setup has not been initiated');
    }
    const secret = decryptSecret(user.mfaPendingSecret, this.mfaKey);
    const counter = verifyTotpCode(secret, code, Number(user.mfaLastCounter ?? -1));
    if (counter === null) {
      throw new UnauthorizedError('Invalid TOTP verification code');
    }
    const recovery = generateRecoveryCodes(8);
    await this.users.update(user.id, {
      mfaSecret: user.mfaPendingSecret,
      mfaPendingSecret: '',
      mfaEnabled: true,
      mfaLastCounter: String(counter),
      recoveryCodes: recovery.hashes,
    });
    return { recoveryCodes: recovery.plain };
  }

  public async disableMfa(userId: string, input: MfaDisableDto): Promise<void> {
    const user = await this.getCurrentUser(userId);
    if (!user.mfaEnabled) {
      throw new BadRequestError('MFA is not enabled on this account');
    }
    let verified = false;
    if (input.password && user.passwordHash) {
      verified = await verifyPassword(input.password, user.passwordHash);
    }
    if (!verified && input.code && user.mfaSecret) {
      const secret = decryptSecret(user.mfaSecret, this.mfaKey);
      const counter = verifyTotpCode(secret, input.code, Number(user.mfaLastCounter ?? -1));
      if (counter !== null) {
        verified = true;
      } else {
        const recovery = consumeRecoveryCode(input.code, user.recoveryCodes ?? []);
        verified = recovery.matched;
      }
    }
    if (!verified) {
      throw new UnauthorizedError('Invalid password or MFA code');
    }
    await this.users.update(user.id, {
      mfaEnabled: false,
      mfaSecret: '',
      mfaPendingSecret: '',
      mfaLastCounter: '-1',
      recoveryCodes: [],
    });
  }

  public async verifyMfaChallenge(
    input: MfaVerifyDto,
    meta: SessionClientMeta = {},
  ): Promise<AuthSuccessResult> {
    if (!this.dataSource) {
      throw new BadRequestError('MFA challenge verification is unavailable');
    }
    const id = input.challengeId ?? input.tempToken!;
    const challengeRepo = this.dataSource.getRepository(MfaChallenge);
    const challenge = await challengeRepo.findOne({ where: { id } });

    if (
      !challenge ||
      challenge.usedAt !== null ||
      challenge.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedError('MFA challenge is invalid or expired');
    }

    if (challenge.attempts >= MFA_MAX_ATTEMPTS) {
      throw new UnauthorizedError('Too many failed MFA attempts');
    }

    const user = await this.users.findById(challenge.userId);
    if (
      !user ||
      user.isActive === false ||
      !user.mfaEnabled ||
      !user.mfaSecret ||
      (user.tokenVersion ?? 0) !== challenge.tokenVersion
    ) {
      throw new UnauthorizedError('MFA challenge is no longer valid');
    }

    const secret = decryptSecret(user.mfaSecret, this.mfaKey);
    const counter = verifyTotpCode(secret, input.code, Number(user.mfaLastCounter ?? -1));

    if (counter !== null) {
      await challengeRepo.update({ id: challenge.id }, { usedAt: new Date() });
      await this.users.update(user.id, { mfaLastCounter: String(counter) });
      return this.createSession(user, { ...meta, rememberMe: challenge.rememberMe });
    }

    const recovery = consumeRecoveryCode(input.code, user.recoveryCodes ?? []);
    if (recovery.matched) {
      await challengeRepo.update({ id: challenge.id }, { usedAt: new Date() });
      await this.users.update(user.id, { recoveryCodes: recovery.remainingHashes });
      return this.createSession(user, { ...meta, rememberMe: challenge.rememberMe });
    }

    await challengeRepo.update({ id: challenge.id }, { attempts: challenge.attempts + 1 });
    throw new UnauthorizedError('Invalid MFA verification code');
  }

  /**
   * Refresh token rotation: the presented token is revoked and replaced by a new one in the same
   * family. Presenting a token that was already rotated or revoked revokes the whole family.
   */
  public async refresh(refreshToken: string): Promise<AuthTokens> {
    const claims = this.tokens.verifyRefreshToken(refreshToken);
    const stored = await this.findStoredToken(refreshToken, claims);

    if (stored.revokedAt) {
      await this.refreshTokens.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    const user = await this.users.findById(stored.userId);
    if (!user || user.isActive === false) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    if (
      claims.tokenVersion !== undefined &&
      (user.tokenVersion ?? 0) !== claims.tokenVersion
    ) {
      await this.refreshTokens.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    let sessionExpiresAt: Date | undefined;
    if (this.dataSource && claims.sessionId) {
      const session = await this.dataSource.getRepository(AuthSession).findOne({
        where: { id: claims.sessionId, userId: user.id },
      });
      if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
        await this.refreshTokens.revokeFamily(stored.familyId);
        throw new UnauthorizedError('Session has been revoked or expired');
      }
      sessionExpiresAt = session.expiresAt;
    }

    const next = this.createRefreshToken(
      user.id,
      stored.familyId,
      claims.sessionId,
      claims.tokenVersion,
      sessionExpiresAt,
    );
    const rotated = await this.refreshTokens.rotate(stored.id, next.record);
    if (!rotated) {
      await this.refreshTokens.revokeFamily(stored.familyId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    if (this.dataSource && claims.sessionId) {
      await this.dataSource
        .getRepository(AuthSession)
        .update({ id: claims.sessionId }, { refreshJti: next.record.id });
    }

    return this.buildTokens(user, next.token, claims.sessionId, claims.tokenVersion);
  }

  /** Revokes the session the refresh token belongs to. Idempotent for already-revoked sessions. */
  public async logout(refreshToken: string): Promise<void> {
    const claims = this.tokens.verifyRefreshToken(refreshToken, { ignoreExpiration: true });
    const stored = await this.findStoredToken(refreshToken, claims);
    await this.refreshTokens.revokeFamily(stored.familyId);
    if (this.dataSource && claims.sessionId) {
      await this.dataSource
        .getRepository(AuthSession)
        .update({ id: claims.sessionId, revokedAt: IsNull() }, { revokedAt: new Date() });
    }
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
    sessionId?: string,
    tokenVersion?: number,
    maxExpiresAt?: Date,
  ): { token: string; record: NewRefreshToken } {
    const tokenId = randomUUID();
    const token = this.tokens.signRefreshToken({
      userId,
      tokenId,
      familyId,
      sessionId,
      tokenVersion,
    });
    const defaultExpiry = new Date(Date.now() + this.config.JWT_REFRESH_EXPIRES_IN * 1000);
    const expiresAt =
      maxExpiresAt && maxExpiresAt.getTime() < defaultExpiry.getTime()
        ? maxExpiresAt
        : defaultExpiry;
    return {
      token,
      record: {
        id: tokenId,
        userId,
        familyId,
        tokenHash: this.tokens.hashToken(token),
        expiresAt,
      },
    };
  }

  private buildTokens(
    user: User,
    refreshToken: string,
    sessionId?: string,
    tokenVersion?: number,
  ): AuthTokens {
    return {
      tokenType: 'Bearer',
      accessToken: this.tokens.signAccessToken({
        id: user.id,
        role: user.role,
        organizationId: user.organizationId ?? null,
        ...(sessionId !== undefined && { sessionId }),
        ...(tokenVersion !== undefined && { tokenVersion }),
      }),
      accessTokenExpiresIn: this.config.JWT_ACCESS_EXPIRES_IN,
      refreshToken,
      refreshTokenExpiresIn: this.config.JWT_REFRESH_EXPIRES_IN,
    };
  }
}
