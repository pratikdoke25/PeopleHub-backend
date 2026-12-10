import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/** Derives a 32-byte AES-256 key from the configured secret. */
const deriveKey = (secret: string): Buffer => createHash('sha256').update(secret).digest();

/** Encrypts plaintext with AES-256-GCM; format `v1:<ivHex>:<tagHex>:<cipherHex>`. */
export const encryptSecret = (plaintext: string, secret: string): string => {
  if (!plaintext) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

/** Decrypts a value produced by `encryptSecret`. */
export const decryptSecret = (ciphertext: string, secret: string): string => {
  if (!ciphertext) return '';
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted secret format');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveKey(secret),
    Buffer.from(ivHex!, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex!, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex!, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};

export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
