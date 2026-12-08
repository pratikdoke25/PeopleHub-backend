import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { UnauthorizedError } from '../../../common/errors/app-error';
import { TokenService } from '../token.service';

/**
 * Requires a valid access token in `Authorization: Bearer <token>` and sets `req.user`.
 * Responds 401 when the header is missing or malformed, or the token is invalid or expired.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  public canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    if (!header) {
      throw new UnauthorizedError('Authentication required');
    }

    const [scheme, token, ...rest] = header.trim().split(/\s+/);
    if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) {
      throw new UnauthorizedError('Authorization header must be in the format: Bearer <token>');
    }

    req.user = this.tokens.verifyAccessToken(token);
    return true;
  }
}
