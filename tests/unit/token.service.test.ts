import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import { describe, it, expect } from 'vitest';
import { env } from '../../src/config/env';
import { TOKEN_ISSUER, TokenService } from '../../src/modules/auth/token.service';

const tokenService = new TokenService(env);

const user = { id: randomUUID(), role: 'manager' as const, organizationId: null };
const tenantUser = { id: randomUUID(), role: 'user' as const, organizationId: randomUUID() };
const refreshClaims = { userId: user.id, tokenId: randomUUID(), familyId: randomUUID() };

describe('TokenService Unit Tests', () => {
  describe('access tokens', () => {
    it('should round-trip the user id, role and null organizationId', () => {
      const token = tokenService.signAccessToken(user);

      expect(tokenService.verifyAccessToken(token)).toEqual(user);
    });

    it('should round-trip the user id, role and populated organizationId', () => {
      const token = tokenService.signAccessToken(tenantUser);

      expect(tokenService.verifyAccessToken(token)).toEqual(tenantUser);
    });

    it('should use HS256, the configured lifetime and the issuer', () => {
      const token = tokenService.signAccessToken(user);
      const decoded = jwt.decode(token, { complete: true })!;
      const payload = decoded.payload as jwt.JwtPayload;

      expect(decoded.header.alg).toBe('HS256');
      expect(payload.exp! - payload.iat!).toBe(env.JWT_ACCESS_EXPIRES_IN);
      expect(payload.iss).toBe(TOKEN_ISSUER);
      expect(payload.sub).toBe(user.id);
    });

    it('should reject an expired token with a specific message', () => {
      const token = jwt.sign({ role: 'user', type: 'access' }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        issuer: TOKEN_ISSUER,
        expiresIn: -1,
      });

      expect(() => tokenService.verifyAccessToken(token)).toThrow('Access token has expired');
    });

    it('should reject a refresh token', () => {
      const token = tokenService.signRefreshToken(refreshClaims);

      expect(() => tokenService.verifyAccessToken(token)).toThrow('Invalid access token');
    });

    it('should reject a token signed with the access secret but missing required claims', () => {
      const token = jwt.sign({ type: 'access' }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        issuer: TOKEN_ISSUER,
        expiresIn: 60,
      });

      expect(() => tokenService.verifyAccessToken(token)).toThrow('Invalid access token');
    });

    it('should reject a token from another issuer', () => {
      const token = jwt.sign({ role: 'user', type: 'access' }, env.JWT_ACCESS_SECRET, {
        subject: user.id,
        issuer: 'someone-else',
        expiresIn: 60,
      });

      expect(() => tokenService.verifyAccessToken(token)).toThrow('Invalid access token');
    });

    it('should reject an unsigned ("alg: none") token', () => {
      const token = jwt.sign({ role: 'admin', type: 'access' }, '', {
        algorithm: 'none',
        subject: user.id,
        issuer: TOKEN_ISSUER,
      });

      expect(() => tokenService.verifyAccessToken(token)).toThrow('Invalid access token');
    });
  });

  describe('refresh tokens', () => {
    it('should round-trip the user, token and family ids', () => {
      const token = tokenService.signRefreshToken(refreshClaims);

      expect(tokenService.verifyRefreshToken(token)).toEqual(refreshClaims);
    });

    it('should not be verifiable with the access secret', () => {
      const token = tokenService.signAccessToken(user);

      expect(() => tokenService.verifyRefreshToken(token)).toThrow('Invalid refresh token');
    });

    it('should reject expired tokens unless ignoreExpiration is set', () => {
      const token = jwt.sign(
        { type: 'refresh', fam: refreshClaims.familyId },
        env.JWT_REFRESH_SECRET,
        {
          algorithm: 'HS256',
          subject: refreshClaims.userId,
          jwtid: refreshClaims.tokenId,
          issuer: TOKEN_ISSUER,
          expiresIn: -1,
        },
      );

      expect(() => tokenService.verifyRefreshToken(token)).toThrow('Refresh token has expired');
      expect(tokenService.verifyRefreshToken(token, { ignoreExpiration: true })).toEqual(
        refreshClaims,
      );
    });

    it('should reject an access token', () => {
      const token = tokenService.signAccessToken(user);

      expect(() => tokenService.verifyRefreshToken(token)).toThrow('Invalid refresh token');
    });

    it('should reject a token signed with the refresh secret but missing required claims', () => {
      const token = jwt.sign({ type: 'refresh' }, env.JWT_REFRESH_SECRET, {
        issuer: TOKEN_ISSUER,
        expiresIn: 60,
      });

      expect(() => tokenService.verifyRefreshToken(token)).toThrow('Invalid refresh token');
    });
  });
});
