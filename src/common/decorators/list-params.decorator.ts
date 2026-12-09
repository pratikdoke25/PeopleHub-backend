import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { validationError } from '../errors/validation-error';
import { listParamsSchema, toListOptions, type ListOptions } from '../pagination/pagination';

/**
 * The validated pagination and search parameters (`page_no`, `page_size`, `search`) as
 * `ListOptions`. `POST` requests send them as request headers, other requests in the query string.
 * Invalid values are answered with 400 "Validation failed".
 *
 *   @Get()
 *   list(@ListParams() list: ListOptions) {}
 */
export const ListParams = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ListOptions => {
    const req = context.switchToHttp().getRequest<Request>();
    const parsed = listParamsSchema.safeParse(req.method === 'POST' ? req.headers : req.query);
    if (!parsed.success) {
      throw validationError(parsed.error);
    }
    return toListOptions(parsed.data);
  },
);
