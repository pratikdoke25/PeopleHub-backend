import {
  Catch,
  HttpException,
  Inject,
  NotFoundException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request } from 'express';
import { appConfig, type AppConfig } from '../../config/app.config';
import { AppError, NotFoundError } from '../errors/app-error';
import type { ApiErrorResponse } from '../interfaces/api-response.interface';
import { logger } from '../logger/logger';

/** An error carrying a 4xx `status`, as Express and body-parser (http-errors) raise. */
const isClientError = (err: Error): err is Error & { status: number } => {
  const { status } = err as { status?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500;
};

/**
 * Turns every error into the standard error envelope
 * `{ success: false, message, errors?, stack?, timestamp }`.
 *
 * - `AppError` (thrown by services, guards and validation) keeps its status, message and details.
 * - Malformed JSON bodies answer 400; other request errors from Express keep their 4xx status.
 * - Anything else is unexpected: it is logged and answered with a generic 500.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    @Inject(appConfig.KEY) private readonly config: AppConfig,
  ) {}

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const err = this.toError(exception, ctx.getRequest<Request>());

    let statusCode = 500;
    let message = 'Internal Server Error';
    let details: unknown = undefined;

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      message = err.message;
      details = err.details;
    } else if ((err as { type?: unknown }).type === 'entity.parse.failed') {
      // Malformed JSON payload
      statusCode = 400;
      message = 'Invalid JSON payload received';
    } else if (err instanceof HttpException) {
      statusCode = err.getStatus();
      message = err.message;
    } else if (isClientError(err)) {
      // Other request errors raised by Express and body-parser, e.g. 413 for a payload over the
      // size limit or 400 for a malformed percent-encoding in a URL parameter.
      statusCode = err.status;
      message = err.message;
    } else {
      // Unexpected internal errors
      logger.error(`Unhandled error: ${err.message}`, err.stack);
    }

    const responsePayload: ApiErrorResponse = {
      success: false,
      message,
      ...(details !== undefined && { errors: details }),
      ...(this.config.NODE_ENV !== 'production' && { stack: err.stack }),
      timestamp: new Date().toISOString(),
    };

    this.httpAdapterHost.httpAdapter.reply(ctx.getResponse(), responsePayload, statusCode);
  }

  /** The error to report, recovered from the forms in which NestJS delivers it. */
  private toError(exception: unknown, request: Request): Error {
    // NestJS answers a request that matches no route with NotFoundException (application code
    // throws AppError subclasses instead).
    if (exception instanceof NotFoundException) {
      return new NotFoundError(`Route ${request.method} ${request.originalUrl} not found`);
    }
    // Errors from Express middleware (e.g. body-parser's malformed-JSON and payload-too-large
    // errors) arrive wrapped in an HttpException; report the original error.
    if (exception instanceof HttpException && exception.cause instanceof Error) {
      return exception.cause;
    }
    return exception instanceof Error ? exception : new Error(String(exception));
  }
}
