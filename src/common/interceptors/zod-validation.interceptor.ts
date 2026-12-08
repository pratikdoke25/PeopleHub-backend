import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { ZodError, type ZodType } from 'zod';
import { BadRequestError } from '../errors/app-error';

/** Zod schemas for the parts of a request to validate. */
export interface RequestValidationSchema {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Validates the request against Zod schemas and replaces each part with the parsed result (so
 * transforms such as trimming and defaults apply), before any parameter is read for the handler.
 * It runs after the guards, and fails with 400 and per-field errors.
 *
 * Validation is request-wide (body, then query, then params, stopping at the first invalid part)
 * rather than a pipe per parameter, so the errors reported are always the same.
 */
export class ZodValidationInterceptor implements NestInterceptor {
  constructor(private readonly schema: RequestValidationSchema) {}

  public async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<Request>();
    const { body, query, params } = this.schema;

    try {
      if (body) {
        // Express 4 always set `req.body` (to `{}` when there was no body); Express 5 leaves it
        // undefined, so default it to keep validation messages for a missing body unchanged.
        req.body = await body.parseAsync(req.body ?? {});
      }
      if (query) {
        const validatedQuery = await query.parseAsync(req.query);
        // `req.query` is a getter in Express 5, so it is redefined instead of assigned.
        Object.defineProperty(req, 'query', {
          value: validatedQuery,
          writable: true,
          configurable: true,
          enumerable: true,
        });
      }
      if (params) {
        req.params = (await params.parseAsync(req.params)) as Request['params'];
      }
    } catch (error) {
      if (error instanceof ZodError) {
        const formattedErrors = error.issues.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        }));
        throw new BadRequestError('Validation failed', formattedErrors);
      }
      throw error;
    }

    return next.handle();
  }
}
