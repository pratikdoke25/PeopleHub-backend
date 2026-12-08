import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import Redis from 'ioredis';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { appConfig, type AppConfig } from '../../config/app.config';
import { BadRequestError, UnauthorizedError } from '../../common/errors/app-error';
import { logger } from '../../common/logger/logger';
import { TOKEN_ISSUER } from './token.service';

interface OtpSession {
  userId: string;
  otpHash: string;
  attempts: number;
  expiresAt: number;
}

const tempTokenClaimsSchema = z.object({
  sub: z.string().uuid(),
  jti: z.string().uuid(),
  type: z.literal('mfa_pending'),
});

const sessionKey = (jti: string): string => `otp:mfa:${jti}`;

@Injectable()
export class OtpService {
  private redisClient: Redis | null = null;
  private readonly memoryStore = new Map<string, OtpSession>();
  // The last plain OTP generated for each user; kept only in the test environment.
  private readonly lastOtpsByUser = new Map<string, string>();

  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {
    this.initRedis();
  }

  private initRedis(): void {
    if (this.config.NODE_ENV === 'test') {
      return;
    }

    try {
      this.redisClient = new Redis(this.config.REDIS_URL, {
        maxRetriesPerRequest: 1,
        lazyConnect: true,
        retryStrategy: () => null, // Don't crash on reconnection attempts
      });
      // Failures are handled per call (memory fallback); without a listener ioredis reports
      // every connection error as an unhandled error event.
      this.redisClient.on('error', () => undefined);

      this.redisClient.connect().catch((error) => {
        logger.warn(
          '⚠️  Redis connection failed for OTP store; falling back to in-memory store:',
          error,
        );
        this.redisClient = null;
      });
    } catch {
      this.redisClient = null;
    }
  }

  /**
   * Generates a 6-digit OTP and creates a temporary MFA session token.
   */
  public async createOtp(
    userId: string,
  ): Promise<{ tempToken: string; otp: string; expiresIn: number }> {
    const jti = randomUUID();
    const otp = await this.issueOtp(jti, userId);

    const tempToken = jwt.sign(
      {
        sub: userId,
        jti,
        type: 'mfa_pending',
      },
      this.config.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: this.config.OTP_EXPIRES_IN,
        issuer: TOKEN_ISSUER,
      },
    );

    return { tempToken, otp, expiresIn: this.config.OTP_EXPIRES_IN };
  }

  /**
   * Verifies the provided 6-digit OTP against the temporary session token.
   * Returns the userId on success, or throws 401 on failure.
   */
  public async verifyOtp(tempToken: string, otp: string): Promise<string> {
    const claims = this.verifyTempToken(tempToken);
    const session = await this.getSession(claims.jti);

    if (!session) {
      throw new UnauthorizedError('Verification code has expired or has already been used');
    }

    if (session.userId !== claims.sub) {
      await this.deleteSession(claims.jti);
      throw new UnauthorizedError('Invalid verification session');
    }

    // Check attempts limit
    if (session.attempts >= this.config.OTP_MAX_ATTEMPTS) {
      await this.deleteSession(claims.jti);
      throw new UnauthorizedError('Too many failed attempts. Please sign in again.');
    }

    const isMatch = this.compareOtpHash(otp, session.otpHash);

    if (!isMatch) {
      session.attempts += 1;
      const remaining = this.config.OTP_MAX_ATTEMPTS - session.attempts;

      if (remaining <= 0) {
        await this.deleteSession(claims.jti);
        throw new UnauthorizedError('Too many failed attempts. Please sign in again.');
      }

      await this.storeSession(
        claims.jti,
        session,
        Math.max(1, Math.floor((session.expiresAt - Date.now()) / 1000)),
      );
      throw new UnauthorizedError(`Invalid verification code. ${remaining} attempt(s) remaining.`);
    }

    // Burn OTP immediately upon success (single-use)
    await this.deleteSession(claims.jti);
    this.lastOtpsByUser.delete(claims.sub);

    return session.userId;
  }

  /**
   * Generates and returns a fresh OTP for an existing, unexpired tempToken.
   */
  public async resendOtp(
    tempToken: string,
  ): Promise<{ otp: string; expiresIn: number; userId: string }> {
    const claims = this.verifyTempToken(tempToken);
    const existing = await this.getSession(claims.jti);

    if (!existing) {
      throw new BadRequestError('Verification session has expired. Please sign in again.');
    }

    const otp = await this.issueOtp(claims.jti, claims.sub);
    return { otp, expiresIn: this.config.OTP_EXPIRES_IN, userId: claims.sub };
  }

  /**
   * Helper used by tests to retrieve the latest OTP generated for a user.
   */
  public getLastOtpForUser(userId: string): string | undefined {
    return this.lastOtpsByUser.get(userId);
  }

  /** Generates a new 6-digit OTP and stores it as the session's code (attempts start at 0). */
  private async issueOtp(jti: string, userId: string): Promise<string> {
    const otp = randomInt(100000, 1000000).toString();
    const session: OtpSession = {
      userId,
      otpHash: this.hashOtp(otp),
      attempts: 0,
      expiresAt: Date.now() + this.config.OTP_EXPIRES_IN * 1000,
    };
    await this.storeSession(jti, session, this.config.OTP_EXPIRES_IN);

    if (this.config.NODE_ENV === 'test') {
      this.lastOtpsByUser.set(userId, otp);
    }
    return otp;
  }

  private hashOtp(otp: string): string {
    return createHash('sha256').update(otp).digest('hex');
  }

  private compareOtpHash(otp: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashOtp(otp), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private verifyTempToken(token: string): z.infer<typeof tempTokenClaimsSchema> {
    try {
      const payload = jwt.verify(token, this.config.JWT_ACCESS_SECRET, {
        algorithms: ['HS256'],
        issuer: TOKEN_ISSUER,
      });

      const parsed = tempTokenClaimsSchema.safeParse(payload);
      if (!parsed.success) {
        throw new UnauthorizedError('Invalid temporary authentication token');
      }

      return parsed.data;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Verification code has expired. Please sign in again.');
      }
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid temporary authentication token');
    }
  }

  private async storeSession(jti: string, session: OtpSession, ttlSeconds: number): Promise<void> {
    const key = sessionKey(jti);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.setex(key, ttlSeconds, JSON.stringify(session));
        return;
      } catch (error) {
        logger.warn('Failed to write OTP to Redis, falling back to memory:', error);
      }
    }

    // Drop expired sessions (e.g. abandoned logins); otherwise memory would grow without limit.
    const now = Date.now();
    for (const [storedKey, stored] of this.memoryStore) {
      if (stored.expiresAt <= now) {
        this.memoryStore.delete(storedKey);
      }
    }
    this.memoryStore.set(key, session);
  }

  private async getSession(jti: string): Promise<OtpSession | null> {
    const key = sessionKey(jti);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        const raw = await this.redisClient.get(key);
        if (raw) {
          return JSON.parse(raw) as OtpSession;
        }
      } catch (error) {
        logger.warn('Failed to read OTP from Redis, checking memory:', error);
      }
    }

    const mem = this.memoryStore.get(key);
    if (!mem) {
      return null;
    }

    if (Date.now() > mem.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }

    return mem;
  }

  private async deleteSession(jti: string): Promise<void> {
    const key = sessionKey(jti);

    if (this.redisClient && this.redisClient.status === 'ready') {
      try {
        await this.redisClient.del(key);
      } catch (error) {
        logger.warn('Failed to delete OTP from Redis:', error);
      }
    }

    this.memoryStore.delete(key);
  }
}
