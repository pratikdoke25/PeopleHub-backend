import {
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
import { User } from '../../users/entities/user.entity';
import { Employee } from './employee.entity';

export const DOCUMENT_CATEGORIES = ['identity', 'contract', 'certificate', 'other'] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

@Entity({ name: 'employee_documents' })
@Index('employee_documents_employee_id_idx', ['employeeId'])
export class EmployeeDocument {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'employee_documents_pkey' })
  id!: string;

  @Column({ name: 'employee_id', type: 'uuid' })
  employeeId!: string;

  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'employee_id',
    foreignKeyConstraintName: 'employee_documents_employee_id_employees_id_fk',
  })
  employee?: Relation<Employee>;

  @Column({ type: 'varchar', length: 150 })
  title!: string;

  @Column({ type: 'varchar', length: 30, default: 'other' })
  category!: DocumentCategory;

  @Column({ type: 'varchar', length: 100 })
  file!: string;

  @Column({ name: 'original_name', type: 'varchar', length: 255 })
  originalName!: string;

  @Column({ name: 'content_type', type: 'varchar', length: 80 })
  contentType!: string;

  @Column({ type: 'integer' })
  size!: number;

  @Column({ name: 'uploaded_by_id', type: 'uuid', nullable: true })
  uploadedById?: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'uploaded_by_id',
    foreignKeyConstraintName: 'employee_documents_uploaded_by_id_users_id_fk',
  })
  uploadedBy?: Relation<User> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
