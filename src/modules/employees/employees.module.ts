import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DocumentsController } from './documents.controller';
import { EmployeeDocumentsService } from './employee-documents.service';
import { EmployeeController } from './employee.controller';
import { EmployeeRepository } from './employee.repository';
import { EmployeeService } from './employee.service';

@Module({
  imports: [AuthModule],
  controllers: [EmployeeController, DocumentsController],
  providers: [EmployeeRepository, EmployeeService, EmployeeDocumentsService],
  exports: [EmployeeRepository, EmployeeService],
})
export class EmployeesModule {}
