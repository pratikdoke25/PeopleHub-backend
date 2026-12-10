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
    await AppDataSource.query(`
      TRUNCATE TABLE
        audit_events,
        email_messages,
        notifications,
        notification_preferences,
        payroll_lines,
        payroll_items,
        payroll_runs,
        compensation_lines,
        compensations,
        leave_requests,
        leave_balances,
        leave_types,
        attendance_records,
        employee_documents,
        employees,
        departments,
        mfa_challenges,
        password_reset_tokens,
        auth_sessions,
        permission_overrides,
        refresh_tokens,
        users,
        role_grants,
        roles,
        locations,
        organizations
      CASCADE
    `);
  });

  afterAll(async () => {
    await AppDataSource.destroy();
    await server.stop();
    await db.close();
  });
};
