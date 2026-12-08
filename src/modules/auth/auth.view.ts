import type { AuthSuccessResult, AuthTokens, MfaRequiredResult } from './auth.types';
import { userView, type UserView } from '../users/user.view';

export interface LoginView {
  user: UserView;
  tokens: AuthTokens;
}

export interface MfaRequiredView {
  mfaRequired: true;
  tempToken: string;
  expiresIn: number;
}

export interface TokensView {
  tokens: AuthTokens;
}

export const loginView = ({ user, tokens }: AuthSuccessResult): LoginView => ({
  user: userView(user),
  tokens,
});

export const mfaRequiredView = ({ tempToken, expiresIn }: MfaRequiredResult): MfaRequiredView => ({
  mfaRequired: true,
  tempToken,
  expiresIn,
});

export const tokensView = (tokens: AuthTokens): TokensView => ({ tokens });
