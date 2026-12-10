import { MigrationInterface, QueryRunner } from 'typeorm';

export class PeopleHubFullSchema1795600000000 implements MigrationInterface {
  name = 'PeopleHubFullSchema1795600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Extend organizations table
    await queryRunner.query(`
      ALTER TABLE "organizations"
        ALTER COLUMN "name" TYPE character varying(150),
        ADD COLUMN "industry" character varying(100) NOT NULL DEFAULT '',
        ADD COLUMN "email" character varying(254) NOT NULL DEFAULT '',
        ADD COLUMN "phone" character varying(30) NOT NULL DEFAULT '',
        ADD COLUMN "address" text NOT NULL DEFAULT '',
        ADD COLUMN "timezone" character varying(80) NOT NULL DEFAULT 'Asia/Kolkata',
        ADD COLUMN "is_active" boolean NOT NULL DEFAULT true,
        ADD COLUMN "manager_scope" character varying(20) NOT NULL DEFAULT 'department',
        ADD COLUMN "shift_start" time NOT NULL DEFAULT '09:00:00',
        ADD COLUMN "shift_end" time NOT NULL DEFAULT '18:00:00',
        ADD COLUMN "break_minutes" smallint NOT NULL DEFAULT 60,
        ADD COLUMN "late_grace_minutes" smallint NOT NULL DEFAULT 0,
        ADD COLUMN "working_days" jsonb NOT NULL DEFAULT '[0,1,2,3,4]'::jsonb,
        ADD COLUMN "payroll_currency" character varying(3) NOT NULL DEFAULT 'INR'
    `);

    // 2. Roles & RoleGrants
    await queryRunner.query(`
      CREATE TABLE "roles" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "name" character varying(80) NOT NULL,
        "code" character varying(80) NOT NULL,
        "scope" character varying(20) NOT NULL,
        "is_protected" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "role_org_code" UNIQUE ("organization_id", "code"),
        CONSTRAINT "roles_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "roles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`CREATE INDEX "roles_org_idx" ON "roles" ("organization_id")`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "role_org_name" ON "roles" (lower("name"), "organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "role_grants" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "role_id" uuid NOT NULL,
        "module" character varying(30) NOT NULL,
        "can_view" boolean NOT NULL DEFAULT false,
        "can_create" boolean NOT NULL DEFAULT false,
        "can_edit" boolean NOT NULL DEFAULT false,
        "can_delete" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "grant_role_module" UNIQUE ("role_id", "module"),
        CONSTRAINT "role_grants_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "role_grants_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    // 3. Extend users table
    await queryRunner.query(`
      ALTER TABLE "users"
        ALTER COLUMN "name" TYPE character varying(150),
        ADD COLUMN "role_id" uuid,
        ADD COLUMN "display_name" character varying(150) NOT NULL DEFAULT '',
        ADD COLUMN "username" character varying(80),
        ADD COLUMN "phone" character varying(30) NOT NULL DEFAULT '',
        ADD COLUMN "is_active" boolean NOT NULL DEFAULT true,
        ADD COLUMN "is_staff" boolean NOT NULL DEFAULT false,
        ADD COLUMN "is_superuser" boolean NOT NULL DEFAULT false,
        ADD COLUMN "last_login" TIMESTAMP WITH TIME ZONE,
        ADD COLUMN "token_version" integer NOT NULL DEFAULT 0,
        ADD COLUMN "mfa_secret" text NOT NULL DEFAULT '',
        ADD COLUMN "mfa_pending_secret" text NOT NULL DEFAULT '',
        ADD COLUMN "mfa_enabled" boolean NOT NULL DEFAULT false,
        ADD COLUMN "mfa_last_counter" bigint NOT NULL DEFAULT -1,
        ADD COLUMN "recovery_codes" jsonb NOT NULL DEFAULT '[]'::jsonb,
        ADD CONSTRAINT "users_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "user_email_ci" ON "users" (lower("email"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "user_username_ci" ON "users" (lower("username")) WHERE "username" IS NOT NULL`,
    );

    // 4. PermissionOverrides, AuthSessions, PasswordResetTokens, MfaChallenges
    await queryRunner.query(`
      CREATE TABLE "permission_overrides" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "module" character varying(30) NOT NULL,
        "can_view" boolean NOT NULL DEFAULT false,
        "can_create" boolean NOT NULL DEFAULT false,
        "can_edit" boolean NOT NULL DEFAULT false,
        "can_delete" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "override_user_module" UNIQUE ("user_id", "module"),
        CONSTRAINT "permission_overrides_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "permission_overrides_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "auth_sessions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "revoked_at" TIMESTAMP WITH TIME ZONE,
        "user_agent" character varying(250) NOT NULL DEFAULT '',
        "ip_address" inet,
        "refresh_jti" character varying(255) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "password_reset_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "digest" character varying(64) NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "used_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "password_reset_tokens_digest_unique" UNIQUE ("digest"),
        CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "mfa_challenges" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "token_version" integer NOT NULL DEFAULT 0,
        "remember_me" boolean NOT NULL DEFAULT false,
        "attempts" smallint NOT NULL DEFAULT 0,
        "used_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "mfa_challenges_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "mfa_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "mfa_challenges_user_id_idx" ON "mfa_challenges" ("user_id")`,
    );

    // 5. Departments & Employees (deferred circular FK for departments.head_id)
    await queryRunner.query(`
      CREATE TABLE "departments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "name" character varying(80) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "head_id" uuid,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "departments_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "departments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "departments_org_idx" ON "departments" ("organization_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "department_org_name_unique" ON "departments" (lower("name"), "organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "employees" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "user_id" uuid,
        "employee_code" character varying(30) NOT NULL,
        "first_name" character varying(80) NOT NULL,
        "last_name" character varying(80) NOT NULL,
        "email" character varying(254) NOT NULL,
        "phone" character varying(30) NOT NULL DEFAULT '',
        "personal_email" character varying(254) NOT NULL DEFAULT '',
        "address" text NOT NULL DEFAULT '',
        "emergency_contact_name" character varying(150) NOT NULL DEFAULT '',
        "emergency_contact_phone" character varying(30) NOT NULL DEFAULT '',
        "job_title" character varying(120) NOT NULL,
        "department_id" uuid NOT NULL,
        "manager_id" uuid,
        "start_date" date NOT NULL,
        "end_date" date,
        "employment_type" character varying(20) NOT NULL DEFAULT 'full_time',
        "status" character varying(20) NOT NULL DEFAULT 'active',
        "location" character varying(120) NOT NULL DEFAULT '',
        "archived_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "employees_user_id_unique" UNIQUE ("user_id"),
        CONSTRAINT "employee_date_order" CHECK (end_date IS NULL OR end_date >= start_date),
        CONSTRAINT "employees_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "employees_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "employees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "employees_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "employees_manager_id_employees_id_fk" FOREIGN KEY ("manager_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "employees_org_status_dept_idx" ON "employees" ("organization_id", "status", "department_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "employee_org_code" ON "employees" (lower("employee_code"), "organization_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "employee_org_email" ON "employees" (lower("email"), "organization_id")`,
    );

    await queryRunner.query(`
      ALTER TABLE "departments"
        ADD CONSTRAINT "departments_head_id_employees_id_fk" FOREIGN KEY ("head_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(`
      CREATE TABLE "employee_documents" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "employee_id" uuid NOT NULL,
        "title" character varying(150) NOT NULL,
        "category" character varying(30) NOT NULL DEFAULT 'other',
        "file" character varying(100) NOT NULL,
        "original_name" character varying(255) NOT NULL,
        "content_type" character varying(80) NOT NULL,
        "size" integer NOT NULL,
        "uploaded_by_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "employee_documents_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "employee_documents_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "employee_documents_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "employee_documents_employee_id_idx" ON "employee_documents" ("employee_id")`,
    );

    // 6. Attendance
    await queryRunner.query(`
      CREATE TABLE "attendance_records" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "employee_id" uuid NOT NULL,
        "date" date NOT NULL,
        "check_in" TIMESTAMP WITH TIME ZONE,
        "check_out" TIMESTAMP WITH TIME ZONE,
        "break_minutes" smallint NOT NULL DEFAULT 0,
        "status" character varying(20) NOT NULL,
        "source" character varying(12) NOT NULL DEFAULT 'manual',
        "notes" character varying(500) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "attendance_employee_day" UNIQUE ("employee_id", "date"),
        CONSTRAINT "attendance_time_order" CHECK (check_out IS NULL OR (check_in IS NOT NULL AND check_out > check_in)),
        CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "attendance_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "attendance_records_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "one_open_attendance" ON "attendance_records" ("employee_id") WHERE "check_in" IS NOT NULL AND "check_out" IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "attendance_org_date_idx" ON "attendance_records" ("organization_id", "date")`,
    );

    // 7. Leaves
    await queryRunner.query(`
      CREATE TABLE "leave_types" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "name" character varying(80) NOT NULL,
        "code" character varying(30) NOT NULL,
        "description" character varying(500) NOT NULL DEFAULT '',
        "is_paid" boolean NOT NULL DEFAULT true,
        "is_active" boolean NOT NULL DEFAULT true,
        "requires_balance" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "leave_type_org_code" UNIQUE ("organization_id", "code"),
        CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "leave_types_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "leave_types_org_idx" ON "leave_types" ("organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "leave_balances" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "employee_id" uuid NOT NULL,
        "leave_type_id" uuid NOT NULL,
        "year" smallint NOT NULL,
        "allocated" smallint NOT NULL,
        "used" smallint NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "leave_balance_employee_type_year" UNIQUE ("employee_id", "leave_type_id", "year"),
        CONSTRAINT "leave_balance_nonnegative" CHECK (used <= allocated),
        CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "leave_balances_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "leave_balances_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "leave_balances_leave_type_id_leave_types_id_fk" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "leave_balances_org_idx" ON "leave_balances" ("organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "leave_requests" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "employee_id" uuid NOT NULL,
        "leave_type_id" uuid NOT NULL,
        "start_date" date NOT NULL,
        "end_date" date NOT NULL,
        "days" smallint NOT NULL,
        "reason" character varying(1000) NOT NULL,
        "status" character varying(12) NOT NULL DEFAULT 'pending',
        "reviewed_by_id" uuid,
        "reviewed_at" TIMESTAMP WITH TIME ZONE,
        "review_note" character varying(1000) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "leave_date_order" CHECK (end_date >= start_date),
        CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "leave_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "leave_requests_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "leave_requests_leave_type_id_leave_types_id_fk" FOREIGN KEY ("leave_type_id") REFERENCES "leave_types"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "leave_requests_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "leave_requests_org_status_start_idx" ON "leave_requests" ("organization_id", "status", "start_date")`,
    );

    // 8. Compensation & Payroll
    await queryRunner.query(`
      CREATE TABLE "compensations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "employee_id" uuid NOT NULL,
        "effective_from" date NOT NULL,
        "currency" character varying(3) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "compensation_employee_date" UNIQUE ("employee_id", "effective_from"),
        CONSTRAINT "compensations_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "compensations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "compensations_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "compensations_org_idx" ON "compensations" ("organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "compensation_lines" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "compensation_id" uuid NOT NULL,
        "label" character varying(100) NOT NULL,
        "kind" character varying(12) NOT NULL,
        "amount" numeric(14,2) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "compensation_amount_positive" CHECK (amount >= 0),
        CONSTRAINT "compensation_lines_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "compensation_lines_compensation_id_compensations_id_fk" FOREIGN KEY ("compensation_id") REFERENCES "compensations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "payroll_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "period" date NOT NULL,
        "payment_date" date NOT NULL,
        "currency" character varying(3) NOT NULL,
        "status" character varying(12) NOT NULL DEFAULT 'draft',
        "finalized_by_id" uuid,
        "finalized_at" TIMESTAMP WITH TIME ZONE,
        "paid_at" TIMESTAMP WITH TIME ZONE,
        "payment_reference" character varying(150) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "payroll_org_period" UNIQUE ("organization_id", "period"),
        CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "payroll_runs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "payroll_runs_finalized_by_id_users_id_fk" FOREIGN KEY ("finalized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "payroll_runs_org_idx" ON "payroll_runs" ("organization_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "payroll_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "employee_id" uuid NOT NULL,
        "compensation_id" uuid NOT NULL,
        "employee_name" character varying(180) NOT NULL,
        "employee_code" character varying(30) NOT NULL,
        "job_title" character varying(120) NOT NULL,
        "department_name" character varying(80) NOT NULL,
        "gross" numeric(14,2) NOT NULL,
        "deductions" numeric(14,2) NOT NULL,
        "net" numeric(14,2) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "payroll_item_run_employee" UNIQUE ("run_id", "employee_id"),
        CONSTRAINT "payroll_net_nonnegative" CHECK (net >= 0),
        CONSTRAINT "payroll_items_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "payroll_items_run_id_payroll_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "payroll_items_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "payroll_items_compensation_id_compensations_id_fk" FOREIGN KEY ("compensation_id") REFERENCES "compensations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "payroll_lines" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "item_id" uuid NOT NULL,
        "label" character varying(100) NOT NULL,
        "kind" character varying(12) NOT NULL,
        "amount" numeric(14,2) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "payroll_lines_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "payroll_lines_item_id_payroll_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "payroll_items"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    // 9. Notifications, Email Outbox & Audit
    await queryRunner.query(`
      CREATE TABLE "notification_preferences" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "email_enabled" boolean NOT NULL DEFAULT true,
        "in_app_enabled" boolean NOT NULL DEFAULT true,
        "leave_updates" boolean NOT NULL DEFAULT true,
        "payroll_updates" boolean NOT NULL DEFAULT true,
        "weekly_digest" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "notification_preferences_user_id_unique" UNIQUE ("user_id"),
        CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "category" character varying(30) NOT NULL,
        "title" character varying(150) NOT NULL,
        "body" text NOT NULL,
        "target_id" character varying(80) NOT NULL DEFAULT '',
        "read_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "notifications_user_id_idx" ON "notifications" ("user_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "email_messages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "recipient" character varying(254) NOT NULL,
        "subject" character varying(200) NOT NULL,
        "body" text NOT NULL,
        "attempts" smallint NOT NULL DEFAULT 0,
        "sent_at" TIMESTAMP WITH TIME ZONE,
        "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "last_error" character varying(100) NOT NULL DEFAULT '',
        "deduplication_key" character varying(200),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "email_messages_deduplication_key_unique" UNIQUE ("deduplication_key"),
        CONSTRAINT "email_messages_pkey" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "email_messages_due_idx" ON "email_messages" ("sent_at", "next_attempt_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "audit_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "organization_id" uuid NOT NULL,
        "actor_id" uuid,
        "action" character varying(100) NOT NULL,
        "target_type" character varying(80) NOT NULL,
        "target_id" character varying(80) NOT NULL,
        "details" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "request_id" character varying(64) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "audit_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "audit_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "audit_events_org_created_idx" ON "audit_events" ("organization_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."audit_events_org_created_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_events"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."email_messages_due_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "email_messages"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."notifications_user_id_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notifications"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "notification_preferences"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payroll_lines"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payroll_items"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."payroll_runs_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "payroll_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "compensation_lines"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."compensations_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "compensations"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."leave_requests_org_status_start_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leave_requests"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."leave_balances_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leave_balances"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."leave_types_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "leave_types"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."attendance_org_date_idx"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."one_open_attendance"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "attendance_records"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."employee_documents_employee_id_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "employee_documents"`);
    await queryRunner.query(
      `ALTER TABLE "departments" DROP CONSTRAINT IF EXISTS "departments_head_id_employees_id_fk"`,
    );
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."employee_org_email"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."employee_org_code"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."employees_org_status_dept_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "employees"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."department_org_name_unique"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."departments_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "departments"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."mfa_challenges_user_id_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "mfa_challenges"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."password_reset_tokens_user_id_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "password_reset_tokens"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."auth_sessions_user_id_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_sessions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "permission_overrides"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."user_username_ci"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."user_email_ci"`);
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_role_id_roles_id_fk"`,
    );
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "recovery_codes",
        DROP COLUMN IF EXISTS "mfa_last_counter",
        DROP COLUMN IF EXISTS "mfa_enabled",
        DROP COLUMN IF EXISTS "mfa_pending_secret",
        DROP COLUMN IF EXISTS "mfa_secret",
        DROP COLUMN IF EXISTS "token_version",
        DROP COLUMN IF EXISTS "last_login",
        DROP COLUMN IF EXISTS "is_superuser",
        DROP COLUMN IF EXISTS "is_staff",
        DROP COLUMN IF EXISTS "is_active",
        DROP COLUMN IF EXISTS "phone",
        DROP COLUMN IF EXISTS "username",
        DROP COLUMN IF EXISTS "display_name",
        DROP COLUMN IF EXISTS "role_id",
        ALTER COLUMN "name" TYPE character varying(100)
    `);
    await queryRunner.query(`DROP TABLE IF EXISTS "role_grants"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."role_org_name"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."roles_org_idx"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roles"`);
    await queryRunner.query(`
      ALTER TABLE "organizations"
        DROP COLUMN IF EXISTS "payroll_currency",
        DROP COLUMN IF EXISTS "working_days",
        DROP COLUMN IF EXISTS "late_grace_minutes",
        DROP COLUMN IF EXISTS "break_minutes",
        DROP COLUMN IF EXISTS "shift_end",
        DROP COLUMN IF EXISTS "shift_start",
        DROP COLUMN IF EXISTS "manager_scope",
        DROP COLUMN IF EXISTS "is_active",
        DROP COLUMN IF EXISTS "timezone",
        DROP COLUMN IF EXISTS "address",
        DROP COLUMN IF EXISTS "phone",
        DROP COLUMN IF EXISTS "email",
        DROP COLUMN IF EXISTS "industry",
        ALTER COLUMN "name" TYPE character varying(100)
    `);
  }
}
