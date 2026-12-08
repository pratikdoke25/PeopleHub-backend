import { describe, it, expect } from 'vitest';
import { parseDuration } from '../../src/common/utils/duration';
import {
  getDummyPasswordHash,
  hashPassword,
  verifyPassword,
} from '../../src/common/utils/password';

describe('parseDuration', () => {
  it.each([
    ['900', 900],
    ['30s', 30],
    ['15m', 900],
    ['12h', 43_200],
    ['7d', 604_800],
  ])('should parse %s as %i seconds', (input, expected) => {
    expect(parseDuration(input)).toBe(expected);
  });

  it.each(['', '15 minutes', '1.5h', '-5m', '10w'])('should reject "%s"', (input) => {
    expect(() => parseDuration(input)).toThrow('Invalid duration');
  });
});

describe('password hashing', () => {
  it('should hash with bcrypt and verify only the right password', async () => {
    const hash = await hashPassword('S3cure-Passw0rd');

    expect(hash).toMatch(/^\$2[aby]\$04\$/); // cost factor from BCRYPT_SALT_ROUNDS (4 in tests)
    expect(await verifyPassword('S3cure-Passw0rd', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });

  it('should salt hashes so the same password hashes differently', async () => {
    expect(await hashPassword('same-password')).not.toBe(await hashPassword('same-password'));
  });

  it('should cache the dummy hash used for unknown-email logins', async () => {
    const first = await getDummyPasswordHash();

    expect(first).toMatch(/^\$2[aby]\$/);
    expect(await getDummyPasswordHash()).toBe(first);
  });
});
