import type { User } from '../users/entities/user.entity';
import type { UserRole } from '../users/user.types';

/** Identity attached to `req.user` by `JwtAuthGuard`. */
export interface AuthUser {
  id: string;
  role: UserRole;
  organizationId: string | null;
  sessionId?: string;
  tokenVersion?: number;
}

/** Verified claims of a refresh token. */
export interface RefreshTokenClaims {
  userId: string;
  tokenId: string;
  familyId: string;
  sessionId?: string;
  tokenVersion?: number;
}

export interface AuthTokens {
  tokenType: 'Bearer';
  accessToken: string;
  /** Access token lifetime in seconds. */
  accessTokenExpiresIn: number;
  refreshToken: string;
  /** Refresh token lifetime in seconds. */
  refreshTokenExpiresIn: number;
}

export interface AuthSuccessResult {
  user: User;
  tokens: AuthTokens;
}

export interface MfaRequiredResult {
  mfaRequired: true;
  tempToken: string;
  expiresIn: number;
  challengeId?: string;
  mfaMethod?: 'email_otp' | 'totp';
}

/** Returned by AuthService.login; either an MFA challenge or direct tokens. */
export type LoginResult = ({ mfaRequired: false } & AuthSuccessResult) | MfaRequiredResult;
