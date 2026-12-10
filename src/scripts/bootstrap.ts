import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { z } from 'zod';
import { logger } from '../common/logger/logger';
import { NestLoggerAdapter } from '../common/logger/nest-logger.adapter';
import { hashPassword } from '../common/utils/password';
import { AppConfigModule } from '../config/config.module';
import { closeDatabase, connectDatabase } from '../database';
import { DatabaseModule } from '../database/database.module';
import { Organization } from '../modules/organizations/entities/organization.entity';
import { RbacRepository } from '../modules/rbac/rbac.repository';
import { User } from '../modules/users/entities/user.entity';
import { passwordSchema, userEmailSchema, userNameSchema } from '../modules/users/dto/user.dto';

const inputSchema = z.object({
  ORG_NAME: z.string().trim().min(2).max(150).default('Default Organization'),
  ORG_SLUG: z.string().trim().min(2).max(100).default('default-org'),
  ADMIN_EMAIL: userEmailSchema,
  ADMIN_PASSWORD: passwordSchema,
  ADMIN_NAME: userNameSchema.default('Super Admin'),
});

@Module({
  imports: [AppConfigModule, DatabaseModule],
  providers: [RbacRepository],
})
class BootstrapModule {}

const run = async (): Promise<void> => {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  }
  const { ORG_NAME, ORG_SLUG, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = parsed.data;

  const app = await NestFactory.createApplicationContext(BootstrapModule, {
    logger: new NestLoggerAdapter(),
    abortOnError: false,
  });
  const rbac = app.get(RbacRepository);
  const ds = await connectDatabase();

  const orgRepo = ds.getRepository(Organization);
  let org = await orgRepo.findOneBy({ slug: ORG_SLUG });
  if (!org) {
    org = await orgRepo.save(orgRepo.create({ name: ORG_NAME, slug: ORG_SLUG }));
    logger.info(`Created organization '${org.name}' (${org.slug})`);
  }

  const roles = await rbac.ensureOrganizationDefaultRoles(org.id);
  const superAdminRole = roles.find((r) => r.code === 'super-admin')!;

  const userRepo = ds.getRepository(User);
  const existing = await userRepo.findOneBy({ email: ADMIN_EMAIL });
  if (!existing) {
    await userRepo.save(
      userRepo.create({
        organizationId: org.id,
        roleId: superAdminRole.id,
        name: ADMIN_NAME,
        displayName: ADMIN_NAME,
        email: ADMIN_EMAIL,
        passwordHash: await hashPassword(ADMIN_PASSWORD),
        role: 'org_admin',
        isSuperuser: true,
        isStaff: true,
      }),
    );
    logger.info(`Bootstrapped organization administrator ${ADMIN_EMAIL}`);
  } else {
    logger.info(`Administrator ${ADMIN_EMAIL} already exists`);
  }
};

run()
  .catch((error: unknown) => {
    logger.error(`Bootstrap failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
