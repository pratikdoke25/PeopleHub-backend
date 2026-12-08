import type { LoggerService } from '@nestjs/common';
import { logger } from './logger';

/**
 * Sends NestJS's own log output through the application logger, so it shares its format and
 * `LOG_LEVEL`. NestJS's informational startup messages (module initialization, route mapping) are
 * logged at debug level.
 */
export class NestLoggerAdapter implements LoggerService {
  public log(message: unknown, ...optionalParams: unknown[]): void {
    logger.debug(...this.format(message, optionalParams));
  }

  public debug(message: unknown, ...optionalParams: unknown[]): void {
    logger.debug(...this.format(message, optionalParams));
  }

  public verbose(message: unknown, ...optionalParams: unknown[]): void {
    logger.debug(...this.format(message, optionalParams));
  }

  public warn(message: unknown, ...optionalParams: unknown[]): void {
    logger.warn(...this.format(message, optionalParams));
  }

  public error(message: unknown, ...optionalParams: unknown[]): void {
    logger.error(...this.format(message, optionalParams));
  }

  public fatal(message: unknown, ...optionalParams: unknown[]): void {
    logger.error(...this.format(message, optionalParams));
  }

  /** NestJS passes the log context (e.g. "RoutesResolver") as the last parameter. */
  private format(message: unknown, params: unknown[]): [string, ...unknown[]] {
    const context = params.at(-1);
    if (typeof context === 'string') {
      return [`[${context}] ${String(message)}`, ...params.slice(0, -1)];
    }
    return [String(message), ...params];
  }
}
