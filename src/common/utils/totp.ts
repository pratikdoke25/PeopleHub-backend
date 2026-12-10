import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { sha256Hex } from './crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

export const generateTotpSecret = (bytes = 20): string => {
  const buf = randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
};

const base32Decode = (secret: string): Buffer => {
  const cleaned = secret.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error('Invalid base32 character');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
};

export const generateTotpCode = (secret: string, counter: number): string => {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const bin =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  const code = bin % 10 ** TOTP_DIGITS;
  return code.toString().padStart(TOTP_DIGITS, '0');
};

/**
 * Verifies a 6-digit TOTP code within +/- 1 time step while enforcing replay protection
 * (`counter > lastCounter`). Returns the matched counter or `null`.
 */
export const verifyTotpCode = (
  secret: string,
  code: string,
  lastCounter: number,
  nowMs = Date.now(),
): number | null => {
  if (!/^\d{6}$/.test(code)) return null;
  const currentCounter = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  for (let delta = -1; delta <= 1; delta += 1) {
    const counter = currentCounter + delta;
    if (counter <= lastCounter) continue;
    const expected = generateTotpCode(secret, counter);
    if (timingSafeEqual(Buffer.from(code), Buffer.from(expected))) {
      return counter;
    }
  }
  return null;
};

export const buildOtpAuthUri = (issuer: string, accountLabel: string, secret: string): string => {
  const label = encodeURIComponent(`${issuer}:${accountLabel}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
};

export const generateRecoveryCodes = (
  count = 8,
): { plain: string[]; hashes: string[] } => {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const raw = randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    plain.push(formatted);
    hashes.push(sha256Hex(formatted));
  }
  return { plain, hashes };
};

export const consumeRecoveryCode = (
  code: string,
  storedHashes: string[],
): { matched: boolean; remainingHashes: string[] } => {
  const normalized = code.trim().toUpperCase();
  const digest = sha256Hex(normalized);
  const index = storedHashes.findIndex(
    (h) => h.length === digest.length && timingSafeEqual(Buffer.from(h), Buffer.from(digest)),
  );
  if (index === -1) {
    return { matched: false, remainingHashes: storedHashes };
  }
  const remainingHashes = [...storedHashes.slice(0, index), ...storedHashes.slice(index + 1)];
  return { matched: true, remainingHashes };
};
