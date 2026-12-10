import type { AuthSuccessResult, AuthTokens, MfaRequiredResult } from './auth.types';
import type { AuthSession } from './entities/auth-session.entity';
import { userView, type UserView } from '../users/user.view';

export interface LoginView {
  user: UserView;
  tokens: AuthTokens;
}

export interface MfaRequiredView {
  mfaRequired: true;
  tempToken: string;
  expiresIn: number;
  challengeId?: string;
  mfaMethod?: 'email_otp' | 'totp';
}

export interface TokensView {
  tokens: AuthTokens;
}

export interface AuthSessionView {
  id: string;
  expiresAt: string;
  revokedAt: string | null;
  userAgent: string;
  ipAddress: string | null;
  createdAt: string;
}

export const loginView = ({ user, tokens }: AuthSuccessResult): LoginView => ({
  user: userView(user),
  tokens,
});

export const mfaRequiredView = ({
  tempToken,
  expiresIn,
  challengeId,
  mfaMethod,
}: MfaRequiredResult): MfaRequiredView => ({
  mfaRequired: true,
  tempToken,
  expiresIn,
  ...(challengeId !== undefined && { challengeId }),
  ...(mfaMethod !== undefined && { mfaMethod }),
});

export const tokensView = (tokens: AuthTokens): TokensView => ({ tokens });

export const authSessionView = (s: AuthSession): AuthSessionView => ({
  id: s.id,
  expiresAt: s.expiresAt.toISOString(),
  revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
  userAgent: s.userAgent,
  ipAddress: s.ipAddress ?? null,
  createdAt: s.createdAt.toISOString(),
});
