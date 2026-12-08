import { readdirSync } from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { AppDataSource, isUniqueViolation } from '../../src/database';
import { migrations } from '../../src/database/migrations';
import { UserRepository, type NewUser } from '../../src/modules/users/user.repository';
import { setupTestDatabase } from '../helpers/db';

const userRepository = new UserRepository(AppDataSource);

setupTestDatabase();

const MIGRATIONS_DIR = path.resolve(__dirname, '../../src/database/migrations');

const newUser: NewUser = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  passwordHash: 'x',
  role: 'user',
};

describe('Database (TypeORM + migrations)', () => {
  describe('migrations', () => {
    it('should register every migration file in src/database/migrations/index.ts', () => {
      const files = readdirSync(MIGRATIONS_DIR).filter((file) => /^\d+-\w+\.ts$/.test(file));
      const fileClassNames = files.map((file) => {
        const [timestamp, name] = path.basename(file, '.ts').split('-');
        return `${name}${timestamp}`;
      });

      expect(migrations.map((migration) => migration.name).sort()).toEqual(fileClassNames.sort());
    });

    it('should leave the schema exactly matching the entities (no migration missing)', async () => {
      const pending = await AppDataSource.driver.createSchemaBuilder().log();

      // If this fails, generate a migration: npm run db:migration:generate -- src/database/migrations/<Name>
      expect(pending.upQueries.map((query) => query.query)).toEqual([]);
    });

    it('should revert and re-apply cleanly', async () => {
      await AppDataSource.undoLastMigration();
      expect(await AppDataSource.showMigrations()).toBe(true);

      await AppDataSource.runMigrations();
      expect(await AppDataSource.showMigrations()).toBe(false);
    });
  });

  describe('repositories', () => {
    it('should generate the id and timestamps on insert', async () => {
      const user = await userRepository.create(newUser);

      expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(user.createdAt).toBeInstanceOf(Date);
      expect(user.updatedAt).toBeInstanceOf(Date);
    });

    it('should refresh updatedAt on update', async () => {
      const user = await userRepository.create(newUser);

      const updated = await userRepository.update(user.id, { name: 'Renamed' });

      expect(updated?.name).toBe('Renamed');
      expect(updated!.updatedAt.getTime()).toBeGreaterThan(user.updatedAt.getTime());
      expect(updated!.createdAt).toEqual(user.createdAt);
    });

    it('should report a duplicate email as a unique violation', async () => {
      await userRepository.create(newUser);

      const error = await userRepository.create(newUser).catch((e: unknown) => e);

      expect(isUniqueViolation(error)).toBe(true);
    });
  });
});
