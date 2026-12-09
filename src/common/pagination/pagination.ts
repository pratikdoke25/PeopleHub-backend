import { z } from 'zod';

/** Page size used when a client sends `page_no` without `page_size`. */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Pagination and search parameters accepted by every list endpoint: in the query string for
 * `GET` lists, and as request headers for `POST .../search` (see `@ListParams()`).
 */
export const listParamsSchema = z.object({
  page_no: z.coerce
    .number()
    .int()
    .min(1)
    .optional()
    .meta({ description: 'Page number, starting at 1', example: 1 }),
  page_size: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .meta({
      description: `Records per page (default ${DEFAULT_PAGE_SIZE} when \`page_no\` is given). Without \`page_no\` and \`page_size\`, all records are returned.`,
      example: DEFAULT_PAGE_SIZE,
    }),
  search: z.string().trim().max(100).optional().meta({
    description: 'Case-insensitive text to look for in the searchable fields',
    example: 'acme',
  }),
});

/** Which records a list request asks for. */
export interface ListOptions {
  /** Absent when the client asked for no page: every matching record is returned. */
  page?: { no: number; size: number };
  /** Text to find in the resource's searchable fields. */
  search?: string;
}

export const toListOptions = ({
  page_no,
  page_size,
  search,
}: z.infer<typeof listParamsSchema>): ListOptions => ({
  ...((page_no !== undefined || page_size !== undefined) && {
    page: { no: page_no ?? 1, size: page_size ?? DEFAULT_PAGE_SIZE },
  }),
  ...(search && { search }),
});

/** One page of records, and how many records match in total. */
export interface Page<T> {
  items: T[];
  total: number;
}

/** The `pagination` object of a list response. */
export interface PaginationMeta {
  pageNo: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export const paginationMeta = ({ page }: ListOptions, totalItems: number): PaginationMeta =>
  page
    ? {
        pageNo: page.no,
        pageSize: page.size,
        totalItems,
        totalPages: Math.ceil(totalItems / page.size),
      }
    : // Everything on one page.
      { pageNo: 1, pageSize: totalItems, totalItems, totalPages: totalItems > 0 ? 1 : 0 };
