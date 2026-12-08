import type { User } from '../users/entities/user.entity';
import type { UserRole } from '../users/user.types';

/** Identity attached to `req.user` by the `authenticate` middleware. */
export interface AuthUser {
  id: string;
  role: UserRole;
  organizationId: string | null;
}

/** Verified claims of a refresh token. */
export interface RefreshTokenClaims {
  userId: string;
  tokenId: string;
  familyId: string;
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

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthSuccessResult {
  user: User;
  tokens: AuthTokens;
}

export interface MfaRequiredResult {
  mfaRequired: true;
  tempToken: string;
  expiresIn: number;
}

/** Returned by AuthService.login; either an MFA challenge or direct tokens. */
export type LoginResult = ({ mfaRequired: false } & AuthSuccessResult) | MfaRequiredResult;

export interface VerifyOtpInput {
  tempToken: string;
  otp: string;
}

export interface ResendOtpInput {
  tempToken: string;
}
