import { QueryFailedError, type DataSource } from 'typeorm';
import { AppDataSource } from './data-source';

export { AppDataSource };

/** Opens the connection pool and verifies the database is reachable. */
export const connectDatabase = async (): Promise<DataSource> => {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }
  return AppDataSource;
};

export const closeDatabase = async (): Promise<void> => {
  if (AppDataSource.isInitialized) {
    await AppDataSource.destroy();
  }
};

/** True when `error` is a TypeORM query error with this PostgreSQL error code. */
const hasPgErrorCode = (error: unknown, code: string): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: unknown } | undefined)?.code === code;

/** A unique-constraint violation (e.g. a duplicate email). */
export const isUniqueViolation = (error: unknown): boolean => hasPgErrorCode(error, '23505');

/** A foreign-key violation (e.g. a reference to an organization that doesn't exist). */
export const isForeignKeyViolation = (error: unknown): boolean => hasPgErrorCode(error, '23503');
