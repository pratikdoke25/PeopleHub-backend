import type { ApiSuccessResponse } from '../interfaces/api-response.interface';

/**
 * Builds the standard success envelope `{ success, message, data, timestamp }` that controllers
 * return. The HTTP status comes from the route (`@HttpCode`, or NestJS's default of 201 for
 * `@Post` and 200 otherwise); 204 routes return nothing.
 */
export class ApiResponse {
  public static success<T>(data: T, message = 'Success'): ApiSuccessResponse<T> {
    return {
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    };
  }
}
