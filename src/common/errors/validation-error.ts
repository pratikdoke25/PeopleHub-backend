import type { ZodError } from 'zod';
import { BadRequestError } from './app-error';

/** The 400 "Validation failed" error, with one `{ field, message }` entry per Zod issue. */
export const validationError = (error: ZodError): BadRequestError =>
  new BadRequestError(
    'Validation failed',
    error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
  );
