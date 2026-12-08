import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserSso1795587475671 implements MigrationInterface {
  name = 'AddUserSso1795587475671';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "users"
            ADD "sso_subject" character varying(255)
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ADD CONSTRAINT "users_sso_subject_unique" UNIQUE ("sso_subject")
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "password_hash" DROP NOT NULL
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // SSO-only users have no password. '!' is not a valid bcrypt hash, so it never matches one.
    await queryRunner.query(`
            UPDATE "users" SET "password_hash" = '!' WHERE "password_hash" IS NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "password_hash"
            SET NOT NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "users" DROP CONSTRAINT "users_sso_subject_unique"
        `);
    await queryRunner.query(`
            ALTER TABLE "users" DROP COLUMN "sso_subject"
        `);
  }
}
