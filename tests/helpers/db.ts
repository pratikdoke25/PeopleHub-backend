import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { AppDataSource } from '../../src/database';

/**
 * Runs the test file against a real, in-process PostgreSQL (PGlite) with the project's
 * migrations applied, and empties all tables before each test. No Docker needed.
 *
 * PGlite is served over the PostgreSQL wire protocol, so TypeORM connects with the same `pg`
 * driver it uses in production.
 */
export const setupTestDatabase = (): void => {
  let db: PGlite;
  let server: PGLiteSocketServer;

  beforeAll(async () => {
    db = await PGlite.create();
    server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0 });
    await server.start();

    AppDataSource.setOptions({
      url: `postgresql://postgres:postgres@${server.getServerConn()}/postgres`,
      // PGlite is a single-session database, so all queries share one connection.
      poolSize: 1,
    });
    await AppDataSource.initialize();
    await AppDataSource.runMigrations();
  });

  beforeEach(async () => {
    await AppDataSource.query('TRUNCATE TABLE refresh_tokens, users CASCADE');
  });

  afterAll(async () => {
    await AppDataSource.destroy();
    await server.stop();
    await db.close();
  });
};
