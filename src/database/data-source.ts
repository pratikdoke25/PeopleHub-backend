import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { env } from '../config/env';
import { entities } from './entities';
import { migrations } from './migrations';

/**
 * The application's TypeORM data source (PostgreSQL).
 *
 * The TypeORM CLI loads this file too (`npm run db:migration:generate`), and requires it to export
 * exactly one DataSource, so don't export a second instance from here.
 */
export const AppDataSource = new DataSource({
  type: 'postgres',
  url: env.DATABASE_URL,
  entities,
  migrations,
  // The schema only changes through reviewed migrations, never by syncing from the entities.
  synchronize: false,
  migrationsRun: false,
  // UUID primary keys default to gen_random_uuid(), which is built into PostgreSQL 13+, so no
  // extension has to be installed (installing one needs superuser rights on managed databases).
  uuidExtension: 'pgcrypto',
  installExtensions: false,
  // Failed queries are not logged here: they surface as errors (and are logged by the error
  // handler) without dumping query parameters such as password hashes into the logs.
  logging: env.DB_LOGGING ? 'all' : env.NODE_ENV === 'test' ? false : ['warn', 'migration'],
});
