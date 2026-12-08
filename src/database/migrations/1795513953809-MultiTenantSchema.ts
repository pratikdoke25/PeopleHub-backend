import { MigrationInterface, QueryRunner } from 'typeorm';

export class MultiTenantSchema1795513953809 implements MigrationInterface {
  name = 'MultiTenantSchema1795513953809';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "organizations" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "name" character varying(100) NOT NULL,
                "slug" character varying(100) NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "organizations_slug_unique" UNIQUE ("slug"),
                CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "locations" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "organization_id" uuid NOT NULL,
                "name" character varying(100) NOT NULL,
                "address" character varying(255),
                "city" character varying(100),
                "state" character varying(100),
                "country" character varying(100) NOT NULL DEFAULT 'US',
                "postal_code" character varying(20),
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "locations_org_idx" ON "locations" ("organization_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ADD "organization_id" uuid
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."user_role"
            ADD VALUE IF NOT EXISTS 'super_admin'
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."user_role"
            ADD VALUE IF NOT EXISTS 'org_admin'
        `);
    await queryRunner.query(`
            CREATE INDEX "users_org_idx" ON "users" ("organization_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "locations"
            ADD CONSTRAINT "locations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "locations" DROP CONSTRAINT "locations_organization_id_organizations_id_fk"
        `);
    await queryRunner.query(`
            ALTER TABLE "users" DROP CONSTRAINT "users_organization_id_organizations_id_fk"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."users_org_idx"
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."user_role_old" AS ENUM('admin', 'user', 'manager')
        `);
    await queryRunner.query(`
            ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "role" TYPE "public"."user_role_old" USING "role"::"text"::"public"."user_role_old"
        `);
    await queryRunner.query(`
            ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'user'
        `);
    await queryRunner.query(`
            DROP TYPE "public"."user_role"
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."user_role_old"
            RENAME TO "user_role"
        `);
    await queryRunner.query(`
            ALTER TABLE "users" DROP COLUMN "organization_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."locations_org_idx"
        `);
    await queryRunner.query(`
            DROP TABLE "locations"
        `);
    await queryRunner.query(`
            DROP TABLE "organizations"
        `);
  }
}
