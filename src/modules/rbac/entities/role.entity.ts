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
import { RoleGrant } from './role-grant.entity';

export const ROLE_SCOPES = ['organization', 'team', 'self'] as const;
export type RoleScope = (typeof ROLE_SCOPES)[number];

@Entity({ name: 'roles' })
@Unique('role_org_code', ['organizationId', 'code'])
@Index('roles_org_idx', ['organizationId'])
@Index('role_org_name', { synchronize: false })
export class Role {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'roles_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'roles_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization>;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({ type: 'varchar', length: 80 })
  code!: string;

  @Column({ type: 'varchar', length: 20 })
  scope!: RoleScope;

  @Column({ name: 'is_protected', type: 'boolean', default: false })
  isProtected!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => RoleGrant, (grant) => grant.role)
  grants?: Relation<RoleGrant[]>;
}
