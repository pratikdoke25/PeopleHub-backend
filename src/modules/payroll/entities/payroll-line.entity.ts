import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import type { PayrollLineKind } from './compensation-line.entity';
import { PayrollItem } from './payroll-item.entity';

@Entity({ name: 'payroll_lines' })
export class PayrollLine {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'payroll_lines_pkey' })
  id!: string;

  @Column({ name: 'item_id', type: 'uuid' })
  itemId!: string;

  @ManyToOne(() => PayrollItem, (item) => item.lines, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'item_id',
    foreignKeyConstraintName: 'payroll_lines_item_id_payroll_items_id_fk',
  })
  item?: Relation<PayrollItem>;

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
