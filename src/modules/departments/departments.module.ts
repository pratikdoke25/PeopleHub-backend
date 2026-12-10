import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DepartmentController } from './department.controller';
import { DepartmentRepository } from './department.repository';
import { DepartmentService } from './department.service';

@Module({
  imports: [AuthModule],
  controllers: [DepartmentController],
  providers: [DepartmentRepository, DepartmentService],
  exports: [DepartmentRepository, DepartmentService],
})
export class DepartmentsModule {}
