import { Inject, Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { appConfig, type AppConfig } from '../../config/app.config';
import type { AuthUser, RefreshTokenClaims } from './auth.types';
import { USER_ROLES } from '../users/user.types';
import { UnauthorizedError } from '../../common/errors/app-error';

export const TOKEN_ISSUER = 'peoplehub-api';
const ALGORITHM = 'HS256';

const accessTokenClaims = z.object({
  sub: z.uuid(),
  role: z.enum(USER_ROLES),
  orgId: z.string().uuid().nullable().optional(),
  sid: z.string().uuid().optional(),
  tv: z.number().int().nonnegative().optional(),
  type: z.literal('access'),
});

const refreshTokenClaims = z.object({
  sub: z.uuid(),
  jti: z.uuid(),
  fam: z.uuid(),
  sid: z.string().uuid().optional(),
  tv: z.number().int().nonnegative().optional(),
  type: z.literal('refresh'),
});

@Injectable()
export class TokenService {
  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {}

  public signAccessToken(user: AuthUser): string {
    return jwt.sign(
      {
        role: user.role,
        orgId: user.organizationId ?? null,
        ...(user.sessionId !== undefined && { sid: user.sessionId }),
        ...(user.tokenVersion !== undefined && { tv: user.tokenVersion }),
        type: 'access',
      },
      this.config.JWT_ACCESS_SECRET,
      {
        algorithm: ALGORITHM,
        expiresIn: this.config.JWT_ACCESS_EXPIRES_IN,
        subject: user.id,
        issuer: TOKEN_ISSUER,
      },
    );
  }

  /** Returns the authenticated user, or throws 401 if the token is invalid or expired. */
  public verifyAccessToken(token: string): AuthUser {
    const claims = this.verify(
      token,
      this.config.JWT_ACCESS_SECRET,
      accessTokenClaims,
      'Access token',
    );
    return {
      id: claims.sub,
      role: claims.role,
      organizationId: claims.orgId ?? null,
      ...(claims.sid !== undefined && { sessionId: claims.sid }),
      ...(claims.tv !== undefined && { tokenVersion: claims.tv }),
    };
  }

  public signRefreshToken({
    userId,
    tokenId,
    familyId,
    sessionId,
    tokenVersion,
  }: RefreshTokenClaims): string {
    return jwt.sign(
      {
        type: 'refresh',
        fam: familyId,
        ...(sessionId !== undefined && { sid: sessionId }),
        ...(tokenVersion !== undefined && { tv: tokenVersion }),
      },
      this.config.JWT_REFRESH_SECRET,
      {
        algorithm: ALGORITHM,
        expiresIn: this.config.JWT_REFRESH_EXPIRES_IN,
        subject: userId,
        jwtid: tokenId,
        issuer: TOKEN_ISSUER,
      },
    );
  }

  /**
   * Returns the refresh token's claims, or throws 401 if the signature is invalid or it has expired.
   * `ignoreExpiration` is used by logout, so an expired session can still be revoked.
   */
  public verifyRefreshToken(
    token: string,
    options: { ignoreExpiration?: boolean } = {},
  ): RefreshTokenClaims {
    const claims = this.verify(
      token,
      this.config.JWT_REFRESH_SECRET,
      refreshTokenClaims,
      'Refresh token',
      options.ignoreExpiration,
    );
    return {
      userId: claims.sub,
      tokenId: claims.jti,
      familyId: claims.fam,
      ...(claims.sid !== undefined && { sessionId: claims.sid }),
      ...(claims.tv !== undefined && { tokenVersion: claims.tv }),
    };
  }

  /** SHA-256 hash stored in the database instead of the raw refresh token. */
  public hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  public tokenMatchesHash(token: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashToken(token), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private verify<T>(
    token: string,
    secret: string,
    claimsSchema: z.ZodType<T>,
    label: 'Access token' | 'Refresh token',
    ignoreExpiration = false,
  ): T {
    let payload: unknown;
    try {
      payload = jwt.verify(token, secret, {
        algorithms: [ALGORITHM],
        issuer: TOKEN_ISSUER,
        ignoreExpiration,
      });
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError(`${label} has expired`);
      }
      throw new UnauthorizedError(`Invalid ${label.toLowerCase()}`);
    }

    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) {
      throw new UnauthorizedError(`Invalid ${label.toLowerCase()}`);
    }
    return claims.data;
  }
}
