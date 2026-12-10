import { Module } from '@nestjs/common';
import { APP_FILTER, RouterModule } from '@nestjs/core';
import { AppController } from './app.controller';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppConfigModule } from './config/config.module';
import { env } from './config/env';
import { DatabaseModule } from './database/database.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AuthModule } from './modules/auth/auth.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { HealthModule } from './modules/health/health.module';
import { LeavesModule } from './modules/leaves/leaves.module';
import { LocationsModule } from './modules/locations/locations.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { RbacModule } from './modules/rbac/rbac.module';
import { ReportingModule } from './modules/reporting/reporting.module';
import { SsoModule } from './modules/sso/sso.module';
import { UsersModule } from './modules/users/users.module';

/** Feature modules served under /api/v1. SSO routes exist only when SSO_ENABLED=true. */
const v1Modules = [
  AuthModule,
  ...(env.SSO_ENABLED ? [SsoModule] : []),
  UsersModule,
  RbacModule,
  OrganizationsModule,
  LocationsModule,
  DepartmentsModule,
  EmployeesModule,
  AttendanceModule,
  LeavesModule,
  PayrollModule,
  NotificationsModule,
  ReportingModule,
];

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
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
