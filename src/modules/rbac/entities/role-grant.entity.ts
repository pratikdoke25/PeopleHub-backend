import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { Role } from './role.entity';

@Entity({ name: 'role_grants' })
@Unique('grant_role_module', ['roleId', 'module'])
export class RoleGrant {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'role_grants_pkey' })
  id!: string;

  @Column({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  @ManyToOne(() => Role, (role) => role.grants, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'role_id',
    foreignKeyConstraintName: 'role_grants_role_id_roles_id_fk',
  })
  role?: Relation<Role>;

  @Column({ type: 'varchar', length: 30 })
  module!: string;

  @Column({ name: 'can_view', type: 'boolean', default: false })
  canView!: boolean;

  @Column({ name: 'can_create', type: 'boolean', default: false })
  canCreate!: boolean;

  @Column({ name: 'can_edit', type: 'boolean', default: false })
  canEdit!: boolean;

  @Column({ name: 'can_delete', type: 'boolean', default: false })
  canDelete!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
