import { randomUUID } from 'crypto';
import { QueryFailedError } from 'typeorm';
import { vi } from 'vitest';
import { RefreshToken } from '../../src/modules/auth/entities/refresh-token.entity';
import type { RefreshTokenRepository } from '../../src/modules/auth/refresh-token.repository';
import { User } from '../../src/modules/users/entities/user.entity';
import type { UserRepository } from '../../src/modules/users/user.repository';

export const makeUser = (overrides: Partial<User> = {}): User =>
  Object.assign(new User(), {
    id: randomUUID(),
    name: 'Jane Doe',
    email: 'jane@example.com',
    passwordHash: '$2b$04$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv',
    role: 'user',
    organizationId: null,
    ssoSubject: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  });

export const makeRefreshToken = (overrides: Partial<RefreshToken> = {}): RefreshToken =>
  Object.assign(new RefreshToken(), {
    id: randomUUID(),
    userId: randomUUID(),
    familyId: randomUUID(),
    tokenHash: '0'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    replacedByTokenId: null,
    createdAt: new Date(),
    ...overrides,
  });

/** The error TypeORM throws when an insert or update hits a unique constraint. */
export const makeUniqueViolationError = (): QueryFailedError =>
  new QueryFailedError(
    'INSERT INTO "users" ...',
    [],
    Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' }),
  );

export const createUserRepositoryMock = () => {
  const mock = {
    findPage: vi.fn(),
    findById: vi.fn(),
    findByEmail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  return { mock, repository: mock as unknown as UserRepository };
};

export const createRefreshTokenRepositoryMock = () => {
  const mock = {
    create: vi.fn(),
    findById: vi.fn(),
    rotate: vi.fn(),
    revokeFamily: vi.fn(),
  };
  return { mock, repository: mock as unknown as RefreshTokenRepository };
};
