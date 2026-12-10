import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { EmployeesModule } from '../employees/employees.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { LeaveBalancesController } from './leave-balances.controller';
import { LeaveRequestsController } from './leave-requests.controller';
import { LeaveTypesController } from './leave-types.controller';
import { LeavesService } from './leaves.service';

@Module({
  imports: [AuthModule, EmployeesModule, NotificationsModule],
  controllers: [LeaveTypesController, LeaveBalancesController, LeaveRequestsController],
  providers: [LeavesService],
  exports: [LeavesService],
})
export class LeavesModule {}
