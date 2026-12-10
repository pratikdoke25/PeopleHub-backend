import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Location } from '../../locations/entities/location.entity';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'organizations' })
@Unique('organizations_slug_unique', ['slug'])
export class Organization {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'organizations_pkey' })
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'varchar', length: 100 })
  slug!: string;

  @Column({ type: 'varchar', length: 100, default: '' })
  industry!: string;

  @Column({ type: 'varchar', length: 254, default: '' })
  email!: string;

  @Column({ type: 'varchar', length: 30, default: '' })
  phone!: string;

  @Column({ type: 'text', default: '' })
  address!: string;

  @Column({ type: 'varchar', length: 80, default: 'Asia/Kolkata' })
  timezone!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'manager_scope', type: 'varchar', length: 20, default: 'department' })
  managerScope!: 'department' | 'direct_reports';

  @Column({ name: 'shift_start', type: 'time', default: '09:00:00' })
  shiftStart!: string;

  @Column({ name: 'shift_end', type: 'time', default: '18:00:00' })
  shiftEnd!: string;

  @Column({ name: 'break_minutes', type: 'smallint', default: 60 })
  breakMinutes!: number;

  @Column({ name: 'late_grace_minutes', type: 'smallint', default: 0 })
  lateGraceMinutes!: number;

  @Column({ name: 'working_days', type: 'jsonb', default: [0, 1, 2, 3, 4] })
  workingDays!: number[];

  @Column({ name: 'payroll_currency', type: 'varchar', length: 3, default: 'INR' })
  payrollCurrency!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => User, (user) => user.organization)
  users?: Relation<User[]>;

  @OneToMany(() => Location, (location) => location.organization)
  locations?: Relation<Location[]>;
}
