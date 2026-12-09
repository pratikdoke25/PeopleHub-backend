import {
  ILike,
  type FindOptionsOrder,
  type FindOptionsWhere,
  type ObjectLiteral,
  type Repository,
} from 'typeorm';
import type { ListOptions, Page } from '../common/pagination/pagination';

export interface PageQuery<T extends ObjectLiteral> {
  /** Filter that every record must match (e.g. the tenant). */
  where?: FindOptionsWhere<T>;
  /** Must end with a unique column, so pages don't overlap or skip records. */
  order: FindOptionsOrder<T>;
  /** Text columns `search` is matched against (case-insensitive substring of any of them). */
  searchIn: (keyof T & string)[];
}

/** Escapes LIKE wildcards, so `search` is matched literally. */
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/** Returns the requested page of matching records and the total number of matches. */
export const findPage = async <T extends ObjectLiteral>(
  repository: Repository<T>,
  { where = {}, order, searchIn }: PageQuery<T>,
  { page, search }: ListOptions,
): Promise<Page<T>> => {
  const pattern = search && ILike(`%${escapeLike(search)}%`);
  const [items, total] = await repository.findAndCount({
    // A list of conditions is OR-ed: the filter plus a match in any one search column.
    where: pattern
      ? searchIn.map((column) => ({ ...where, [column]: pattern }) as FindOptionsWhere<T>)
      : where,
    order,
    ...(page && { skip: (page.no - 1) * page.size, take: page.size }),
  });
  return { items, total };
};
