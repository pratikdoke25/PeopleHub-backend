import { randomUUID } from 'crypto';
import bcrypt from 'bcrypt';
import { env } from '../../config/env';

export const hashPassword = (password: string): Promise<string> =>
  bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);

export const verifyPassword = (password: string, passwordHash: string): Promise<boolean> =>
  bcrypt.compare(password, passwordHash);

let dummyHash: Promise<string> | undefined;

/**
 * A valid bcrypt hash of a random value, used to run a full password comparison even when the
 * email doesn't exist, so login response times don't reveal which emails are registered.
 */
export const getDummyPasswordHash = (): Promise<string> => {
  dummyHash ??= hashPassword(randomUUID());
  return dummyHash;
};
