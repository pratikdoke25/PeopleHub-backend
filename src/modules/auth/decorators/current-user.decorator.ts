import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { UnauthorizedError } from '../../../common/errors/app-error';
import type { AuthUser } from '../auth.types';

/** Returns `req.user`, for handlers behind `JwtAuthGuard`. */
export const getAuthUser = (req: Request): AuthUser => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required');
  }
  return req.user;
};

/** The authenticated user (`req.user`) set by `JwtAuthGuard`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    getAuthUser(context.switchToHttp().getRequest<Request>()),
);
