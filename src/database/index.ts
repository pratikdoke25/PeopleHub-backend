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

const UNIQUE_VIOLATION = '23505';

/** True when `error` is a PostgreSQL unique-constraint violation raised by a TypeORM query. */
export const isUniqueViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: unknown } | undefined)?.code === UNIQUE_VIOLATION;
