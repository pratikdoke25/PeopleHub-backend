import type { LoggerService } from '@nestjs/common';
import { logger } from './logger';

/** Forwards a NestJS log call to `logger[level]`, prefixing the log context NestJS passes last. */
const forwardTo =
  (level: 'debug' | 'warn' | 'error') =>
  (message: unknown, ...params: unknown[]): void => {
    const context = params.at(-1);
    if (typeof context === 'string') {
      logger[level](`[${context}] ${String(message)}`, ...params.slice(0, -1));
    } else {
      logger[level](String(message), ...params);
    }
  };

/**
 * Sends NestJS's own log output through the application logger, so it shares its format and
 * `LOG_LEVEL`. NestJS's informational startup messages (module initialization, route mapping) are
 * logged at debug level.
 */
export class NestLoggerAdapter implements LoggerService {
  public log = forwardTo('debug');
  public debug = forwardTo('debug');
  public verbose = forwardTo('debug');
  public warn = forwardTo('warn');
  public error = forwardTo('error');
  public fatal = forwardTo('error');
}
