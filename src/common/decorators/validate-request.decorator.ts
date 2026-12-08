import { UseInterceptors } from '@nestjs/common';
import {
  ZodValidationInterceptor,
  type RequestValidationSchema,
} from '../interceptors/zod-validation.interceptor';

/**
 * Validates the route's request body / query / params with Zod schemas before the handler runs.
 *
 *   @ValidateRequest(createUserSchema)
 *   createUser(@Body() body: CreateUserDto) {}
 */
export const ValidateRequest = (schema: RequestValidationSchema): MethodDecorator =>
  UseInterceptors(new ZodValidationInterceptor(schema));
