import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1795176398144 implements MigrationInterface {
  name = 'InitialSchema1795176398144';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DO $$ BEGIN
                CREATE TYPE "public"."user_role" AS ENUM('admin', 'user', 'manager');
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
    await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "users" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "name" character varying(100) NOT NULL,
                "email" character varying(255) NOT NULL,
                "password_hash" text NOT NULL,
                "role" "public"."user_role" NOT NULL DEFAULT 'user',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "users_email_unique" UNIQUE ("email"),
                CONSTRAINT "users_pkey" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "refresh_tokens" (
                "id" uuid NOT NULL,
                "user_id" uuid NOT NULL,
                "family_id" uuid NOT NULL,
                "token_hash" character varying(64) NOT NULL,
                "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "revoked_at" TIMESTAMP WITH TIME ZONE,
                "replaced_by_token_id" uuid,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "refresh_tokens_family_id_idx" ON "refresh_tokens" ("family_id")
        `);
    await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "refresh_tokens_user_id_idx" ON "refresh_tokens" ("user_id")
        `);
    await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "refresh_tokens"
                ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
            EXCEPTION
                WHEN duplicate_object THEN null;
            END $$;
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refresh_tokens" DROP CONSTRAINT IF EXISTS "refresh_tokens_user_id_users_id_fk"
        `);
    await queryRunner.query(`
            DROP INDEX IF EXISTS "public"."refresh_tokens_user_id_idx"
        `);
    await queryRunner.query(`
            DROP INDEX IF EXISTS "public"."refresh_tokens_family_id_idx"
        `);
    await queryRunner.query(`
            DROP TABLE IF EXISTS "refresh_tokens"
        `);
    await queryRunner.query(`
            DROP TABLE IF EXISTS "users"
        `);
    await queryRunner.query(`
            DROP TYPE IF EXISTS "public"."user_role"
        `);
  }
}
