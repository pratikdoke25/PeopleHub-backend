import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { LeaveType } from './leave-type.entity';

@Entity({ name: 'leave_balances' })
@Unique('leave_balance_employee_type_year', ['employeeId', 'leaveTypeId', 'year'])
@Index('leave_balances_org_idx', ['organizationId'])
@Check('leave_balance_nonnegative', 'used <= allocated')
export class LeaveBalance {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'leave_balances_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'leave_balances_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'leave_balances_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ name: 'leave_type_id', type: 'uuid' })
  leaveTypeId!: string;

  @ManyToOne(() => LeaveType, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'leave_type_id',
    foreignKeyConstraintName: 'leave_balances_leave_type_id_leave_types_id_fk',
  })
  leaveType?: Relation<LeaveType>;

  @Column({ type: 'smallint' })
  year!: number;

  @Column({ type: 'smallint' })
  allocated!: number;

  @Column({ type: 'smallint', default: 0 })
  used!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
