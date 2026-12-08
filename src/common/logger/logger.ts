import { env } from '../../config/env';

/** In increasing order of severity; messages below `LOG_LEVEL` are dropped. */
const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
type LogLevel = (typeof LOG_LEVELS)[number];

const minLevel = LOG_LEVELS.indexOf(env.LOG_LEVEL);

const writer =
  (level: LogLevel) =>
  (message: string, ...args: unknown[]): void => {
    if (LOG_LEVELS.indexOf(level) >= minLevel) {
      console[level](`[${new Date().toISOString()}] [${level.toUpperCase()}]: ${message}`, ...args);
    }
  };

export const logger = {
  debug: writer('debug'),
  info: writer('info'),
  warn: writer('warn'),
  error: writer('error'),
};
