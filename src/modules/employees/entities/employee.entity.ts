import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Department } from '../../departments/entities/department.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'intern'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYEE_STATUSES = ['active', 'inactive'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

@Entity({ name: 'employees' })
@Unique('employees_user_id_unique', ['userId'])
@Index('employees_org_status_dept_idx', ['organizationId', 'status', 'departmentId'])
@Index('employee_org_code', { synchronize: false })
@Index('employee_org_email', { synchronize: false })
@Check('employee_date_order', 'end_date IS NULL OR end_date >= start_date')
export class Employee {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'employees_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'employees_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId?: string | null;

  @OneToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'employees_user_id_users_id_fk',
  })
  user?: Relation<User> | null;

  @Column({ name: 'employee_code', type: 'varchar', length: 30 })
  employeeCode!: string;

  @Column({ name: 'first_name', type: 'varchar', length: 80 })
  firstName!: string;

  @Column({ name: 'last_name', type: 'varchar', length: 80 })
  lastName!: string;

  @Column({ type: 'varchar', length: 254 })
  email!: string;

  @Column({ type: 'varchar', length: 30, default: '' })
  phone!: string;

  @Column({ name: 'personal_email', type: 'varchar', length: 254, default: '' })
  personalEmail!: string;

  @Column({ type: 'text', default: '' })
  address!: string;

  @Column({ name: 'emergency_contact_name', type: 'varchar', length: 150, default: '' })
  emergencyContactName!: string;

  @Column({ name: 'emergency_contact_phone', type: 'varchar', length: 30, default: '' })
  emergencyContactPhone!: string;

  @Column({ name: 'job_title', type: 'varchar', length: 120 })
  jobTitle!: string;

  @Column({ name: 'department_id', type: 'uuid' })
  departmentId!: string;

  @ManyToOne(() => Department, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'department_id',
    foreignKeyConstraintName: 'employees_department_id_departments_id_fk',
  })
  department?: Relation<Department>;

  @Column({ name: 'manager_id', type: 'uuid', nullable: true })
  managerId?: string | null;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({
    name: 'manager_id',
    foreignKeyConstraintName: 'employees_manager_id_employees_id_fk',
  })
  manager?: Relation<Employee> | null;

  @Column({ name: 'start_date', type: 'date' })
  startDate!: string;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate?: string | null;

  @Column({ name: 'employment_type', type: 'varchar', length: 20, default: 'full_time' })
  employmentType!: EmploymentType;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status!: EmployeeStatus;

  @Column({ type: 'varchar', length: 120, default: '' })
  location!: string;

  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  archivedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
