import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';
import { User } from '../../users/entities/user.entity';
import { PayrollItem } from './payroll-item.entity';

export const PAYROLL_RUN_STATUSES = ['draft', 'calculated', 'finalized', 'paid'] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

@Entity({ name: 'payroll_runs' })
@Unique('payroll_org_period', ['organizationId', 'period'])
@Index('payroll_runs_org_idx', ['organizationId'])
export class PayrollRun {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'payroll_runs_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'payroll_runs_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ type: 'date' })
  period!: string;

  @Column({ name: 'payment_date', type: 'date' })
  paymentDate!: string;

  @Column({ type: 'varchar', length: 3 })
  currency!: string;

  @Column({ type: 'varchar', length: 12, default: 'draft' })
  status!: PayrollRunStatus;

  @Column({ name: 'finalized_by_id', type: 'uuid', nullable: true })
  finalizedById?: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'finalized_by_id',
    foreignKeyConstraintName: 'payroll_runs_finalized_by_id_users_id_fk',
  })
  finalizedBy?: Relation<User> | null;

  @Column({ name: 'finalized_at', type: 'timestamptz', nullable: true })
  finalizedAt?: Date | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt?: Date | null;

  @Column({ name: 'payment_reference', type: 'varchar', length: 150, default: '' })
  paymentReference!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => PayrollItem, (item) => item.run)
  items?: Relation<PayrollItem[]>;
}
