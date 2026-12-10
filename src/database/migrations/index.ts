import type { MigrationInterface } from 'typeorm';
import { InitialSchema1795176398144 } from './1795176398144-InitialSchema';
import { MultiTenantSchema1795513953809 } from './1795513953809-MultiTenantSchema';
import { AddUserSso1795587475671 } from './1795587475671-AddUserSso';
import { PeopleHubFullSchema1795600000000 } from './1795600000000-PeopleHubFullSchema';

/**
 * Every migration, oldest first.
 *
 * Migrations are registered here instead of being found with a glob, so the same list works under
 * tsx (dev), Vitest (tests) and the compiled build. After generating a migration, add it here;
 * `tests/integration/database.test.ts` fails if a migration file is not registered.
 */
export const migrations: (new () => MigrationInterface)[] = [
  InitialSchema1795176398144,
  MultiTenantSchema1795513953809,
  AddUserSso1795587475671,
  PeopleHubFullSchema1795600000000,
];
