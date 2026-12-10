import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Compensation } from './compensation.entity';
import { PayrollLine } from './payroll-line.entity';
import { PayrollRun } from './payroll-run.entity';

@Entity({ name: 'payroll_items' })
@Unique('payroll_item_run_employee', ['runId', 'employeeId'])
@Check('payroll_net_nonnegative', 'net >= 0')
export class PayrollItem {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'payroll_items_pkey' })
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  @ManyToOne(() => PayrollRun, (run) => run.items, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'run_id',
    foreignKeyConstraintName: 'payroll_items_run_id_payroll_runs_id_fk',
  })
  run?: Relation<PayrollRun>;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'payroll_items_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ name: 'compensation_id', type: 'uuid' })
  compensationId!: string;

  @ManyToOne(() => Compensation, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'compensation_id',
    foreignKeyConstraintName: 'payroll_items_compensation_id_compensations_id_fk',
  })
  compensation?: Relation<Compensation>;

  @Column({ name: 'employee_name', type: 'varchar', length: 180 })
  employeeName!: string;

  @Column({ name: 'employee_code', type: 'varchar', length: 30 })
  employeeCode!: string;

  @Column({ name: 'job_title', type: 'varchar', length: 120 })
  jobTitle!: string;

  @Column({ name: 'department_name', type: 'varchar', length: 80 })
  departmentName!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  gross!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  deductions!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  net!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => PayrollLine, (line) => line.item)
  lines?: Relation<PayrollLine[]>;
}
