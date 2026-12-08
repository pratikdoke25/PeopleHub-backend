import { Module } from '@nestjs/common';
import { APP_FILTER, RouterModule } from '@nestjs/core';
import { AppController } from './app.controller';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppConfigModule } from './config/config.module';
import { env } from './config/env';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { LocationsModule } from './modules/locations/locations.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { SsoModule } from './modules/sso/sso.module';
import { UsersModule } from './modules/users/users.module';

/** Feature modules served under /api/v1. SSO routes exist only when SSO_ENABLED=true. */
const v1Modules = [
  AuthModule,
  ...(env.SSO_ENABLED ? [SsoModule] : []),
  UsersModule,
  OrganizationsModule,
  LocationsModule,
];

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    HealthModule,
    ...v1Modules,
    // URL layout: /api/health and /api/v1/<feature>. Routes are mounted with RouterModule rather
    // than a global prefix, so a request to an unknown path anywhere (including outside /api)
    // still gets the JSON 404 error response.
    RouterModule.register([
      {
        path: 'api',
        children: [HealthModule, { path: 'v1', children: v1Modules }],
      },
    ]),
  ],
  controllers: [AppController],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
