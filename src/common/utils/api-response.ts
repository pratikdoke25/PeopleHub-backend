import type {
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from '../interfaces/api-response.interface';
import { paginationMeta, type ListOptions } from '../pagination/pagination';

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

  /** The envelope of a list endpoint: one page of `data` plus a `pagination` summary. */
  public static paginated<T>(
    data: T[],
    total: number,
    list: ListOptions,
    message: string,
  ): ApiPaginatedResponse<T> {
    return {
      success: true,
      message,
      data,
      pagination: paginationMeta(list, total),
      timestamp: new Date().toISOString(),
    };
  }
}
