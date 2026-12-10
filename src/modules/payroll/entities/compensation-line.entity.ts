import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Compensation } from './compensation.entity';

export const PAYROLL_LINE_KINDS = ['earning', 'deduction'] as const;
export type PayrollLineKind = (typeof PAYROLL_LINE_KINDS)[number];

@Entity({ name: 'compensation_lines' })
@Check('compensation_amount_positive', 'amount >= 0')
export class CompensationLine {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'compensation_lines_pkey' })
  id!: string;

  @Column({ name: 'compensation_id', type: 'uuid' })
  compensationId!: string;

  @ManyToOne(() => Compensation, (comp) => comp.lines, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'compensation_id',
    foreignKeyConstraintName: 'compensation_lines_compensation_id_compensations_id_fk',
  })
  compensation?: Relation<Compensation>;

  @Column({ type: 'varchar', length: 100 })
  label!: string;

  @Column({ type: 'varchar', length: 12 })
  kind!: PayrollLineKind;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
