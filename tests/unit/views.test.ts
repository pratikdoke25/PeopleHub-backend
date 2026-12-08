import { describe, it, expect } from 'vitest';
import type { AuthTokens } from '../../src/modules/auth/auth.types';
import { loginView, mfaRequiredView, tokensView } from '../../src/modules/auth/auth.view';
import { Location } from '../../src/modules/locations/entities/location.entity';
import { locationListView, locationView } from '../../src/modules/locations/location.view';
import { Organization } from '../../src/modules/organizations/entities/organization.entity';
import {
  organizationListView,
  organizationView,
} from '../../src/modules/organizations/organization.view';
import { userListView, userView } from '../../src/modules/users/user.view';
import { makeRefreshToken, makeUser } from '../helpers/factories';

const tokens: AuthTokens = {
  tokenType: 'Bearer',
  accessToken: 'access',
  accessTokenExpiresIn: 900,
  refreshToken: 'refresh',
  refreshTokenExpiresIn: 604_800,
};

describe('Views Unit Tests', () => {
  describe('userView', () => {
    it('should render only public fields, with ISO 8601 timestamps and organizationId', () => {
      const user = makeUser({ refreshTokens: [makeRefreshToken()] });

      expect(userView(user)).toEqual({
        id: user.id,
        name: 'Jane Doe',
        email: 'jane@example.com',
        role: 'user',
        organizationId: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('should render a list of users', () => {
      const users = [makeUser(), makeUser({ email: 'john@example.com' })];

      expect(userListView(users).map((u) => u.email)).toEqual([
        'jane@example.com',
        'john@example.com',
      ]);
    });
  });

  describe('organizationView', () => {
    it('should render organization fields with ISO timestamps', () => {
      const org = Object.assign(new Organization(), {
        id: '11111111-2222-3333-4444-555555555555',
        name: 'Acme Corp',
        slug: 'acme-corp',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      expect(organizationView(org)).toEqual({
        id: '11111111-2222-3333-4444-555555555555',
        name: 'Acme Corp',
        slug: 'acme-corp',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      expect(organizationListView([org])).toEqual([organizationView(org)]);
    });
  });

  describe('locationView', () => {
    it('should render location fields with ISO timestamps', () => {
      const loc = Object.assign(new Location(), {
        id: '99999999-8888-7777-6666-555555555555',
        organizationId: '11111111-2222-3333-4444-555555555555',
        name: 'Headquarters',
        address: '123 Main St',
        city: 'Metropolis',
        state: 'NY',
        country: 'US',
        postalCode: '10001',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

      expect(locationView(loc)).toEqual({
        id: '99999999-8888-7777-6666-555555555555',
        organizationId: '11111111-2222-3333-4444-555555555555',
        name: 'Headquarters',
        address: '123 Main St',
        city: 'Metropolis',
        state: 'NY',
        country: 'US',
        postalCode: '10001',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      expect(locationListView([loc])).toEqual([locationView(loc)]);
    });
  });

  describe('auth views', () => {
    it('should render the login result without the password hash', () => {
      const user = makeUser();

      const view = loginView({ user, tokens });

      expect(view).toEqual({ user: userView(user), tokens });
      expect(view.user).not.toHaveProperty('passwordHash');
    });

    it('should render the mfa challenge view', () => {
      const view = mfaRequiredView({ mfaRequired: true, tempToken: 'token123', expiresIn: 300 });

      expect(view).toEqual({
        mfaRequired: true,
        tempToken: 'token123',
        expiresIn: 300,
      });
    });

    it('should render the tokens view', () => {
      expect(tokensView(tokens)).toEqual({ tokens });
    });
  });
});
