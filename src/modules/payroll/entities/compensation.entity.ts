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
import { Employee } from '../../employees/entities/employee.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { CompensationLine } from './compensation-line.entity';

@Entity({ name: 'compensations' })
@Unique('compensation_employee_date', ['employeeId', 'effectiveFrom'])
@Index('compensations_org_idx', ['organizationId'])
export class Compensation {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'compensations_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'compensations_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'compensations_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ name: 'effective_from', type: 'date' })
  effectiveFrom!: string;

  @Column({ type: 'varchar', length: 3 })
  currency!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => CompensationLine, (line) => line.compensation)
  lines?: Relation<CompensationLine[]>;
}
