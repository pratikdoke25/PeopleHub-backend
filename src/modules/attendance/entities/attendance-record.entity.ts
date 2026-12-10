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

export const ATTENDANCE_STATUSES = ['present', 'late', 'absent', 'leave', 'half_day'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_SOURCES = ['clock', 'manual'] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCES)[number];

@Entity({ name: 'attendance_records' })
@Unique('attendance_employee_day', ['employeeId', 'date'])
@Index('one_open_attendance', ['employeeId'], {
  unique: true,
  where: '"check_in" IS NOT NULL AND "check_out" IS NULL',
})
@Index('attendance_org_date_idx', ['organizationId', 'date'])
@Check(
  'attendance_time_order',
  'check_out IS NULL OR (check_in IS NOT NULL AND check_out > check_in)',
)
export class AttendanceRecord {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'attendance_records_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'attendance_records_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'attendance_records_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ type: 'date' })
  date!: string;

  @Column({ name: 'check_in', type: 'timestamptz', nullable: true })
  checkIn?: Date | null;

  @Column({ name: 'check_out', type: 'timestamptz', nullable: true })
  checkOut?: Date | null;

  @Column({ name: 'break_minutes', type: 'smallint', default: 0 })
  breakMinutes!: number;

  @Column({ type: 'varchar', length: 20 })
  status!: AttendanceStatus;

  @Column({ type: 'varchar', length: 12, default: 'manual' })
  source!: AttendanceSource;

  @Column({ type: 'varchar', length: 500, default: '' })
  notes!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
