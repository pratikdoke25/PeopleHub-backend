import { closeDatabase, connectDatabase } from './index';
import { logger } from '../common/logger/logger';

/** Applies pending migrations. Run with `npm run db:migrate` (or `node dist/database/migrate.js`). */
const run = async (): Promise<void> => {
  const dataSource = await connectDatabase();
  // All pending migrations run in a single transaction: either all apply or none do.
  const applied = await dataSource.runMigrations({ transaction: 'all' });

  if (applied.length === 0) {
    logger.info('✅ Database schema is up to date');
    return;
  }
  logger.info(
    `✅ Applied ${applied.length} migration(s): ${applied.map((m) => m.name).join(', ')}`,
  );
};

run()
  .catch((error: unknown) => {
    logger.error('❌ Database migration failed:', error);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
