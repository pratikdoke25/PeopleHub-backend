import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { env } from '../../src/config/env';
import { OtpService } from '../../src/modules/auth/otp.service';
import { RefreshTokenRepository } from '../../src/modules/auth/refresh-token.repository';
import { TOKEN_ISSUER, TokenService } from '../../src/modules/auth/token.service';
import { MailService } from '../../src/modules/mail/mail.service';
import { UserRepository } from '../../src/modules/users/user.repository';
import { app, nestApp } from '../helpers/app';
import { setupTestDatabase } from '../helpers/db';
import { createUserAndLogin, TEST_PASSWORD } from '../helpers/auth';

const refreshTokenRepository = nestApp.get(RefreshTokenRepository);
const userRepository = nestApp.get(UserRepository);
const mailService = nestApp.get(MailService);
const otpService = nestApp.get(OtpService);
const tokenService = nestApp.get(TokenService);

setupTestDatabase();

const register = (body: object) => request(app).post('/api/v1/auth/register').send(body);
const login = (body: object) => request(app).post('/api/v1/auth/login').send(body);
const verifyOtp = (body: object) => request(app).post('/api/v1/auth/verify-otp').send(body);
const resendOtp = (body: object) => request(app).post('/api/v1/auth/resend-otp').send(body);
const refresh = (refreshToken: unknown) =>
  request(app).post('/api/v1/auth/refresh').send({ refreshToken });
const logout = (refreshToken: unknown) =>
  request(app).post('/api/v1/auth/logout').send({ refreshToken });
const me = (authorization?: string) => {
  const req = request(app).get('/api/v1/auth/me');
  return authorization ? req.set('Authorization', authorization) : req;
};

const validRegistration = {
  name: 'Jane Doe',
  email: 'jane.doe@example.com',
  password: TEST_PASSWORD,
};

describe('Auth API Integration Tests (/api/v1/auth)', () => {
  describe('POST /register', () => {
    it('should register a user and never return the password', async () => {
      const response = await register(validRegistration);

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        name: 'Jane Doe',
        email: 'jane.doe@example.com',
        role: 'user',
      });
      expect(response.body.data.id).toBeDefined();
      expect(response.body.data).not.toHaveProperty('password');
      expect(response.body.data).not.toHaveProperty('passwordHash');
    });

    it('should store a bcrypt hash, not the plain-text password', async () => {
      await register(validRegistration);

      const stored = await userRepository.findByEmail(validRegistration.email);
      expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(stored?.passwordHash).not.toContain(TEST_PASSWORD);
    });

    it('should normalize the email to lowercase', async () => {
      const response = await register({ ...validRegistration, email: '  Jane.Doe@Example.COM ' });

      expect(response.status).toBe(201);
      expect(response.body.data.email).toBe('jane.doe@example.com');
    });

    it('should ignore a role in the payload (no self-assigned admin)', async () => {
      const response = await register({ ...validRegistration, role: 'admin' });

      expect(response.status).toBe(201);
      expect(response.body.data.role).toBe('user');
    });

    it('should return 409 when the email is already registered (case-insensitive)', async () => {
      await register(validRegistration);
      const response = await register({ ...validRegistration, email: 'JANE.DOE@example.com' });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });

    it.each([
      ['name is missing', { email: 'a@example.com', password: TEST_PASSWORD }, 'name'],
      ['email is invalid', { ...validRegistration, email: 'not-an-email' }, 'email'],
      ['password is too short', { ...validRegistration, password: 'short1' }, 'password'],
      ['password exceeds 72 bytes', { ...validRegistration, password: 'é'.repeat(40) }, 'password'],
    ])('should return 400 when %s', async (_case, body, field) => {
      const response = await register(body);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ field })]),
      );
    });
  });

  describe('POST /login', () => {
    it('should initiate 2FA, send OTP email, and return a temporary token', async () => {
      await register(validRegistration);

      const response = await login({ email: validRegistration.email, password: TEST_PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        mfaRequired: true,
        tempToken: expect.any(String),
        expiresIn: env.OTP_EXPIRES_IN,
      });

      const lastMail = mailService.getLastSentMail();
      expect(lastMail?.to).toBe(validRegistration.email);
      expect(lastMail?.otp).toMatch(/^\d{6}$/);
    });

    it('should accept the email in any letter case', async () => {
      await register(validRegistration);

      const response = await login({ email: 'JANE.DOE@EXAMPLE.COM', password: TEST_PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body.data.mfaRequired).toBe(true);
    });

    it('should return 401 for a wrong password without sending email', async () => {
      await register(validRegistration);
      mailService.clearSentMails();

      const response = await login({ email: validRegistration.email, password: 'Wrong-Passw0rd' });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid email or password');
      expect(mailService.getLastSentMail()).toBeUndefined();
    });

    it('should return the same 401 for an unknown email (no account enumeration)', async () => {
      const response = await login({ email: 'nobody@example.com', password: TEST_PASSWORD });

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid email or password');
    });

    it('should return 400 when the password is missing', async () => {
      const response = await login({ email: validRegistration.email });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('POST /verify-otp', () => {
    it('should exchange tempToken and valid OTP for full access and refresh tokens', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;
      const user = await userRepository.findByEmail(validRegistration.email);
      const otp = otpService.getLastOtpForUser(user!.id)!;

      const verifyRes = await verifyOtp({ tempToken, otp });

      expect(verifyRes.status).toBe(200);
      const { user: verifiedUser, tokens } = verifyRes.body.data;
      expect(verifiedUser.email).toBe(validRegistration.email);
      expect(verifiedUser).not.toHaveProperty('passwordHash');
      expect(tokens).toMatchObject({
        tokenType: 'Bearer',
        accessTokenExpiresIn: 15 * 60,
        refreshTokenExpiresIn: 7 * 24 * 60 * 60,
      });

      const access = jwt.decode(tokens.accessToken) as jwt.JwtPayload;
      const refreshClaims = jwt.decode(tokens.refreshToken) as jwt.JwtPayload;
      expect(access.exp! - access.iat!).toBe(env.JWT_ACCESS_EXPIRES_IN);
      expect(refreshClaims.exp! - refreshClaims.iat!).toBe(env.JWT_REFRESH_EXPIRES_IN);

      // Verify the access token works on protected endpoints
      const meRes = await me(`Bearer ${tokens.accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.id).toBe(user!.id);
    });

    it('should reject tempToken when used as a Bearer access token on protected endpoints', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;

      const meRes = await me(`Bearer ${tempToken}`);
      expect(meRes.status).toBe(401);
    });

    it('should reject wrong OTP and report remaining attempts', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;

      const verifyRes = await verifyOtp({ tempToken, otp: '000000' });
      expect(verifyRes.status).toBe(401);
      expect(verifyRes.body.message).toContain('attempt(s) remaining');
    });

    it('should reject reuse of an already-verified OTP (single-use guarantee)', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;
      const user = await userRepository.findByEmail(validRegistration.email);
      const otp = otpService.getLastOtpForUser(user!.id)!;

      const first = await verifyOtp({ tempToken, otp });
      expect(first.status).toBe(200);

      const second = await verifyOtp({ tempToken, otp });
      expect(second.status).toBe(401);
    });

    it('should invalidate session after exceeding max failed attempts', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;

      let lastRes;
      for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i++) {
        lastRes = await verifyOtp({ tempToken, otp: '000000' });
      }

      expect(lastRes?.status).toBe(401);
      expect(lastRes?.body.message).toContain('Too many failed attempts');
    });
  });

  describe('POST /resend-otp', () => {
    it('should issue and deliver a new OTP code', async () => {
      await register(validRegistration);
      const loginRes = await login({ email: validRegistration.email, password: TEST_PASSWORD });
      const { tempToken } = loginRes.body.data;

      const resendRes = await resendOtp({ tempToken });
      expect(resendRes.status).toBe(200);
      expect(resendRes.body.data.expiresIn).toBe(env.OTP_EXPIRES_IN);

      const user = await userRepository.findByEmail(validRegistration.email);
      const newOtp = otpService.getLastOtpForUser(user!.id)!;
      const verifyRes = await verifyOtp({ tempToken, otp: newOtp });
      expect(verifyRes.status).toBe(200);
    });
  });

  describe('GET /me', () => {
    it('should return the authenticated user without password fields', async () => {
      const { user, authHeader } = await createUserAndLogin({ name: 'Me Myself' });

      const response = await me(authHeader);

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ id: user.id, name: 'Me Myself', role: 'user' });
      expect(response.body.data).not.toHaveProperty('passwordHash');
      expect(response.body.data).not.toHaveProperty('password');
    });

    it('should accept a lowercase "bearer" scheme', async () => {
      const { tokens } = await createUserAndLogin();

      const response = await me(`bearer ${tokens.accessToken}`);

      expect(response.status).toBe(200);
    });

    it('should return 401 when the Authorization header is missing', async () => {
      const response = await me();

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Authentication required');
    });

    it.each(['Token abc.def.ghi', 'Bearer', 'Bearer a b', 'Basic dXNlcjpwYXNz'])(
      'should return 401 for a malformed Authorization header (%s)',
      async (header) => {
        const response = await me(header);

        expect(response.status).toBe(401);
      },
    );

    it('should return 401 for a garbage token', async () => {
      const response = await me('Bearer not-a-jwt');

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid access token');
    });

    it('should return 401 for a token with a tampered signature', async () => {
      const { tokens } = await createUserAndLogin();
      const tampered = `${tokens.accessToken.slice(0, -4)}AAAA`;

      const response = await me(`Bearer ${tampered}`);

      expect(response.status).toBe(401);
    });

    it('should return 401 for a token signed with a different secret', async () => {
      const { user } = await createUserAndLogin();
      const forged = jwt.sign(
        { role: 'admin', type: 'access' },
        'some-other-secret-32-characters-long',
        {
          subject: user.id,
          issuer: TOKEN_ISSUER,
          expiresIn: 60,
        },
      );

      const response = await me(`Bearer ${forged}`);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid access token');
    });

    it('should return 401 for an expired access token', async () => {
      const { user } = await createUserAndLogin();
      const expired = jwt.sign({ role: user.role, type: 'access' }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        issuer: TOKEN_ISSUER,
        expiresIn: -10,
      });

      const response = await me(`Bearer ${expired}`);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Access token has expired');
    });

    it('should return 401 when a refresh token is sent as the access token', async () => {
      const { tokens } = await createUserAndLogin();

      const response = await me(`Bearer ${tokens.refreshToken}`);

      expect(response.status).toBe(401);
    });

    it('should return 401 when the user was deleted after the token was issued', async () => {
      const { user, authHeader } = await createUserAndLogin();
      await userRepository.delete(user.id);

      const response = await me(authHeader);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('User no longer exists');
    });
  });

  describe('POST /refresh', () => {
    it('should return a new access token and a new refresh token', async () => {
      const { tokens } = await createUserAndLogin();

      const response = await refresh(tokens.refreshToken);

      expect(response.status).toBe(200);
      const next = response.body.data.tokens;
      expect(next.tokenType).toBe('Bearer');
      expect(next.refreshToken).not.toBe(tokens.refreshToken);
      expect((await me(`Bearer ${next.accessToken}`)).status).toBe(200);
    });

    it('should rotate: a refresh token can only be used once', async () => {
      const { tokens } = await createUserAndLogin();

      expect((await refresh(tokens.refreshToken)).status).toBe(200);
      const reuse = await refresh(tokens.refreshToken);

      expect(reuse.status).toBe(401);
      expect(reuse.body.message).toBe('Refresh token has been revoked');
    });

    it('should revoke the whole session when an old refresh token is reused', async () => {
      const { tokens } = await createUserAndLogin();
      const rotated = (await refresh(tokens.refreshToken)).body.data.tokens;

      // An attacker replays the stolen, already-rotated token...
      expect((await refresh(tokens.refreshToken)).status).toBe(401);

      // ...so the legitimate latest token is revoked too.
      const response = await refresh(rotated.refreshToken);
      expect(response.status).toBe(401);
    });

    it('should allow only one of two concurrent refreshes with the same token', async () => {
      const { tokens } = await createUserAndLogin();

      const results = await Promise.all([
        refresh(tokens.refreshToken),
        refresh(tokens.refreshToken),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    });

    it('should store only a SHA-256 hash of the refresh token', async () => {
      const { tokens } = await createUserAndLogin();
      const { tokenId } = tokenService.verifyRefreshToken(tokens.refreshToken);

      const stored = await refreshTokenRepository.findById(tokenId);

      expect(stored?.tokenHash).toBe(tokenService.hashToken(tokens.refreshToken));
      expect(stored?.tokenHash).not.toBe(tokens.refreshToken);
    });

    it('should return 401 for an expired refresh token', async () => {
      const { user } = await createUserAndLogin();
      const expired = jwt.sign({ type: 'refresh', fam: randomUUID() }, env.JWT_REFRESH_SECRET, {
        subject: user.id,
        jwtid: randomUUID(),
        issuer: TOKEN_ISSUER,
        expiresIn: -10,
      });

      const response = await refresh(expired);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Refresh token has expired');
    });

    it('should return 401 for a validly signed token that was never issued', async () => {
      const { user } = await createUserAndLogin();
      const unknown = tokenService.signRefreshToken({
        userId: user.id,
        tokenId: randomUUID(),
        familyId: randomUUID(),
      });

      const response = await refresh(unknown);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid refresh token');
    });

    it('should return 401 when an access token is sent as the refresh token', async () => {
      const { tokens } = await createUserAndLogin();

      const response = await refresh(tokens.accessToken);

      expect(response.status).toBe(401);
      expect(response.body.message).toBe('Invalid refresh token');
    });

    it('should return 401 for a garbage token', async () => {
      const response = await refresh('garbage');

      expect(response.status).toBe(401);
    });

    it('should return 400 when the refresh token is missing', async () => {
      const response = await request(app).post('/api/v1/auth/refresh').send({});

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 401 after the user is deleted', async () => {
      const { user, tokens } = await createUserAndLogin();
      await userRepository.delete(user.id);

      const response = await refresh(tokens.refreshToken);

      expect(response.status).toBe(401);
    });
  });

  describe('POST /logout', () => {
    it('should revoke the refresh token so it cannot be used again', async () => {
      const { tokens } = await createUserAndLogin();

      const response = await logout(tokens.refreshToken);
      expect(response.status).toBe(204);

      const afterLogout = await refresh(tokens.refreshToken);
      expect(afterLogout.status).toBe(401);
    });

    it('should end the session even when logging out with an earlier, rotated token', async () => {
      const { tokens } = await createUserAndLogin();
      const rotated = (await refresh(tokens.refreshToken)).body.data.tokens;

      expect((await logout(tokens.refreshToken)).status).toBe(204);

      expect((await refresh(rotated.refreshToken)).status).toBe(401);
    });

    it('should not affect other sessions of the same user', async () => {
      const email = 'multi@example.com';
      const sessionA = await createUserAndLogin({ email });
      const loginRes = await login({ email, password: TEST_PASSWORD });
      const user = await userRepository.findByEmail(email);
      const otp = otpService.getLastOtpForUser(user!.id)!;
      const sessionB = (await verifyOtp({ tempToken: loginRes.body.data.tempToken, otp })).body.data
        .tokens;

      await logout(sessionA.tokens.refreshToken);

      expect((await refresh(sessionB.refreshToken)).status).toBe(200);
    });

    it('should be idempotent', async () => {
      const { tokens } = await createUserAndLogin();

      expect((await logout(tokens.refreshToken)).status).toBe(204);
      expect((await logout(tokens.refreshToken)).status).toBe(204);
    });

    it('should accept an expired refresh token so the session can still be revoked', async () => {
      const { user } = await createUserAndLogin();
      const tokenId = randomUUID();
      const familyId = randomUUID();
      const expired = jwt.sign({ type: 'refresh', fam: familyId }, env.JWT_REFRESH_SECRET, {
        subject: user.id,
        jwtid: tokenId,
        issuer: TOKEN_ISSUER,
        expiresIn: -10,
      });
      await refreshTokenRepository.create({
        id: tokenId,
        userId: user.id,
        familyId,
        tokenHash: tokenService.hashToken(expired),
        expiresAt: new Date(Date.now() - 10_000),
      });

      const response = await logout(expired);

      expect(response.status).toBe(204);
      expect((await refreshTokenRepository.findById(tokenId))?.revokedAt).toBeInstanceOf(Date);
    });

    it('should return 401 for an invalid refresh token', async () => {
      const response = await logout('garbage');

      expect(response.status).toBe(401);
    });

    it('should return 400 when the refresh token is missing', async () => {
      const response = await request(app).post('/api/v1/auth/logout').send({});

      expect(response.status).toBe(400);
    });
  });
});
