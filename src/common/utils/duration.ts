const UNIT_SECONDS = {
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 60 * 60 * 24,
} as const;

export const DURATION_PATTERN = /^(\d+)([smhd]?)$/;

/**
 * Parses a duration such as `900`, `30s`, `15m`, `12h` or `7d` into seconds.
 * A bare number is treated as seconds.
 */
export const parseDuration = (value: string): number => {
  const match = DURATION_PATTERN.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration "${value}". Use e.g. 900, 30s, 15m, 12h or 7d.`);
  }

  const amount = Number(match[1]);
  const unit = (match[2] || 's') as keyof typeof UNIT_SECONDS;
  return amount * UNIT_SECONDS[unit];
};
