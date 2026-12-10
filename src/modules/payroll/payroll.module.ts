import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CompensationsController } from './compensations.controller';
import { PayrollRunsController } from './payroll-runs.controller';
import { PayrollService } from './payroll.service';
import { PayslipsController } from './payslips.controller';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [CompensationsController, PayrollRunsController, PayslipsController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}
