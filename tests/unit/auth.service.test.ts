import { randomUUID } from 'crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UnauthorizedError } from '../../src/common/errors/app-error';
import { hashPassword } from '../../src/common/utils/password';
import { env } from '../../src/config/env';
import { AuthService } from '../../src/modules/auth/auth.service';
import { OtpService } from '../../src/modules/auth/otp.service';
import { TokenService } from '../../src/modules/auth/token.service';
import { MailService } from '../../src/modules/mail/mail.service';
import type { UserService } from '../../src/modules/users/user.service';
import {
  createRefreshTokenRepositoryMock,
  createUserRepositoryMock,
  makeRefreshToken,
  makeUser,
} from '../helpers/factories';

const PASSWORD = 'S3cure-Passw0rd';

const tokenService = new TokenService(env);
const mailService = new MailService(env);
const otpService = new OtpService(env);

describe('AuthService Unit Tests', () => {
  let users: ReturnType<typeof createUserRepositoryMock>['mock'];
  let refreshTokens: ReturnType<typeof createRefreshTokenRepositoryMock>['mock'];
  let userAccounts: { createUser: ReturnType<typeof vi.fn> };
  let authService: AuthService;

  beforeEach(() => {
    const userRepo = createUserRepositoryMock();
    const tokenRepo = createRefreshTokenRepositoryMock();
    users = userRepo.mock;
    refreshTokens = tokenRepo.mock;
    userAccounts = { createUser: vi.fn() };
    authService = new AuthService(
      userRepo.repository,
      tokenRepo.repository,
      userAccounts as unknown as UserService,
      tokenService,
      mailService,
      otpService,
      env,
    );
  });

  /** Issues a real refresh token and a matching stored record for `user`. */
  const issueStoredRefreshToken = (userId: string, overrides = {}) => {
    const claims = { userId, tokenId: randomUUID(), familyId: randomUUID() };
    const token = tokenService.signRefreshToken(claims);
    const record = makeRefreshToken({
      id: claims.tokenId,
      userId,
      familyId: claims.familyId,
      tokenHash: tokenService.hashToken(token),
      ...overrides,
    });
    return { token, record };
  };

  describe('register', () => {
    it('should always create the account with the "user" role', async () => {
      userAccounts.createUser.mockResolvedValue({ id: 'new' });

      await authService.register({ name: 'Jane', email: 'jane@example.com', password: PASSWORD });

      expect(userAccounts.createUser).toHaveBeenCalledWith({
        name: 'Jane',
        email: 'jane@example.com',
        password: PASSWORD,
        role: 'user',
      });
    });
  });

  describe('login', () => {
    it('should initiate 2FA, send OTP email, and return a temporary token', async () => {
      const user = makeUser({ passwordHash: await hashPassword(PASSWORD) });
      users.findByEmail.mockResolvedValue(user);

      const result = await authService.login({ email: 'JANE@example.com', password: PASSWORD });

      expect(users.findByEmail).toHaveBeenCalledWith('jane@example.com');
      expect(result.mfaRequired).toBe(true);
      if (result.mfaRequired) {
        expect(result.tempToken).toEqual(expect.any(String));
        expect(result.expiresIn).toBe(env.OTP_EXPIRES_IN);
      }
      expect(refreshTokens.create).not.toHaveBeenCalled();

      const lastMail = mailService.getLastSentMail();
      expect(lastMail?.to).toBe(user.email);
      expect(lastMail?.otp).toMatch(/^\d{6}$/);
    });

    it('should reject a wrong password without creating a session', async () => {
      users.findByEmail.mockResolvedValue(makeUser({ passwordHash: await hashPassword(PASSWORD) }));

      await expect(
        authService.login({ email: 'jane@example.com', password: 'Wrong-Passw0rd' }),
      ).rejects.toThrow('Invalid email or password');
      expect(refreshTokens.create).not.toHaveBeenCalled();
    });

    it('should reject an unknown email with the same error', async () => {
      users.findByEmail.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'nobody@example.com', password: PASSWORD }),
      ).rejects.toThrow('Invalid email or password');
    });
  });

  describe('verifyOtp', () => {
    it('should verify OTP and return tokens and create a new session', async () => {
      const user = makeUser({ passwordHash: await hashPassword(PASSWORD) });
      users.findById.mockResolvedValue(user);

      const { tempToken, otp } = await otpService.createOtp(user.id);

      const result = await authService.verifyOtp({ tempToken, otp });

      expect(result.user).toBe(user);
      expect(tokenService.verifyAccessToken(result.tokens.accessToken)).toEqual({
        id: user.id,
        role: user.role,
        organizationId: null,
      });

      const claims = tokenService.verifyRefreshToken(result.tokens.refreshToken);
      const stored = refreshTokens.create.mock.calls[0]![0];
      expect(stored).toMatchObject({
        id: claims.tokenId,
        userId: user.id,
        familyId: claims.familyId,
      });
      expect(stored.tokenHash).toBe(tokenService.hashToken(result.tokens.refreshToken));
    });

    it('should reject an invalid OTP', async () => {
      const user = makeUser();
      const { tempToken } = await otpService.createOtp(user.id);

      await expect(authService.verifyOtp({ tempToken, otp: '000000' })).rejects.toThrow(
        'Invalid verification code',
      );
    });
  });

  describe('resendOtp', () => {
    it('should send a fresh OTP to the user', async () => {
      const user = makeUser();
      users.findById.mockResolvedValue(user);
      const { tempToken } = await otpService.createOtp(user.id);

      const result = await authService.resendOtp({ tempToken });

      expect(result.expiresIn).toBe(env.OTP_EXPIRES_IN);
      const lastMail = mailService.getLastSentMail();
      expect(lastMail?.to).toBe(user.email);
    });
  });

  describe('getCurrentUser', () => {
    it('should return the user', async () => {
      const user = makeUser();
      users.findById.mockResolvedValue(user);

      const result = await authService.getCurrentUser(user.id);

      expect(result).toBe(user);
    });

    it('should throw 401 when the user no longer exists', async () => {
      users.findById.mockResolvedValue(null);

      await expect(authService.getCurrentUser(randomUUID())).rejects.toThrow(UnauthorizedError);
    });
  });

  describe('refresh', () => {
    it('should rotate the token within the same session', async () => {
      const user = makeUser();
      const { token, record } = issueStoredRefreshToken(user.id);
      refreshTokens.findById.mockResolvedValue(record);
      users.findById.mockResolvedValue(user);
      refreshTokens.rotate.mockResolvedValue(true);

      const tokens = await authService.refresh(token);

      const [revokedId, next] = refreshTokens.rotate.mock.calls[0]!;
      expect(revokedId).toBe(record.id);
      expect(next.familyId).toBe(record.familyId);
      expect(next.tokenHash).toBe(tokenService.hashToken(tokens.refreshToken));
      expect(tokens.refreshToken).not.toBe(token);
    });

    it('should revoke the whole family when a revoked token is reused', async () => {
      const user = makeUser();
      const { token, record } = issueStoredRefreshToken(user.id, { revokedAt: new Date() });
      refreshTokens.findById.mockResolvedValue(record);

      await expect(authService.refresh(token)).rejects.toThrow('Refresh token has been revoked');
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith(record.familyId);
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });

    it('should revoke the family when a concurrent refresh already rotated the token', async () => {
      const user = makeUser();
      const { token, record } = issueStoredRefreshToken(user.id);
      refreshTokens.findById.mockResolvedValue(record);
      users.findById.mockResolvedValue(user);
      refreshTokens.rotate.mockResolvedValue(false);

      await expect(authService.refresh(token)).rejects.toThrow(UnauthorizedError);
      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith(record.familyId);
    });

    it('should reject a token whose hash does not match the stored record', async () => {
      const user = makeUser();
      const { token, record } = issueStoredRefreshToken(user.id, { tokenHash: 'f'.repeat(64) });
      refreshTokens.findById.mockResolvedValue(record);

      await expect(authService.refresh(token)).rejects.toThrow('Invalid refresh token');
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });

    it('should reject a token that is not in the database', async () => {
      const { token } = issueStoredRefreshToken(randomUUID());
      refreshTokens.findById.mockResolvedValue(null);

      await expect(authService.refresh(token)).rejects.toThrow('Invalid refresh token');
    });
  });

  describe('logout', () => {
    it("should revoke the token's whole session", async () => {
      const { token, record } = issueStoredRefreshToken(randomUUID());
      refreshTokens.findById.mockResolvedValue(record);

      await authService.logout(token);

      expect(refreshTokens.revokeFamily).toHaveBeenCalledWith(record.familyId);
    });

    it('should reject an invalid token', async () => {
      await expect(authService.logout('garbage')).rejects.toThrow(UnauthorizedError);
      expect(refreshTokens.revokeFamily).not.toHaveBeenCalled();
    });
  });
});
