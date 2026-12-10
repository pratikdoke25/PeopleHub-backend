import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmployeesModule } from '../employees/employees.module';
import { DashboardController } from './dashboard.controller';
import { ReportingService } from './reporting.service';
import { ReportsController } from './reports.controller';

@Module({
  imports: [AuthModule, EmployeesModule],
  controllers: [DashboardController, ReportsController],
  providers: [ReportingService],
  exports: [ReportingService],
})
export class ReportingModule {}
