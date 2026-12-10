import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';
import { LeaveType } from './leave-type.entity';

export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

@Entity({ name: 'leave_requests' })
@Index('leave_requests_org_status_start_idx', ['organizationId', 'status', 'startDate'])
@Check('leave_date_order', 'end_date >= start_date')
export class LeaveRequest {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'leave_requests_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'leave_requests_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'leave_requests_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ name: 'leave_type_id', type: 'uuid' })
  leaveTypeId!: string;

  @ManyToOne(() => LeaveType, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'leave_type_id',
    foreignKeyConstraintName: 'leave_requests_leave_type_id_leave_types_id_fk',
  })
  leaveType?: Relation<LeaveType>;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date' })
  endDate!: string;

  @Column({ type: 'smallint' })
  days!: number;

  @Column({ type: 'varchar', length: 1000 })
  reason!: string;

  @Column({ type: 'varchar', length: 12, default: 'pending' })
  status!: LeaveStatus;

  @Column({ name: 'reviewed_by_id', type: 'uuid', nullable: true })
  reviewedById?: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'reviewed_by_id',
    foreignKeyConstraintName: 'leave_requests_reviewed_by_id_users_id_fk',
  })
  reviewedBy?: Relation<User> | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt?: Date | null;

  @Column({ name: 'review_note', type: 'varchar', length: 1000, default: '' })
  reviewNote!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
