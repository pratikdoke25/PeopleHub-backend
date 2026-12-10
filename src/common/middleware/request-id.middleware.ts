import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

/** Attaches a correlation request ID to every HTTP request and response header. */
export const requestIdMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.headers['x-request-id'];
  const requestId =
    typeof header === 'string' && header.trim().length > 0 && header.length <= 64
      ? header.trim()
      : randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
};
