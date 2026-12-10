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
import { USER_ROLES, type UserRole } from '../user.types';
import { Organization } from '../../organizations/entities/organization.entity';
import { RefreshToken } from '../../auth/entities/refresh-token.entity';
import { Role } from '../../rbac/entities/role.entity';

@Entity({ name: 'users' })
@Unique('users_email_unique', ['email'])
@Unique('users_sso_subject_unique', ['ssoSubject'])
@Index('users_org_idx', ['organizationId'])
export class User {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'users_pkey' })
  id!: string;

  @Column({ name: 'organization_id', type: 'uuid', nullable: true })
  organizationId?: string | null;

  @ManyToOne(() => Organization, (org) => org.users, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({
    name: 'organization_id',
    foreignKeyConstraintName: 'users_organization_id_organizations_id_fk',
  })
  organization?: Relation<Organization> | null;

  @Column({ name: 'role_id', type: 'uuid', nullable: true })
  roleId?: string | null;

  @ManyToOne(() => Role, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({
    name: 'role_id',
    foreignKeyConstraintName: 'users_role_id_roles_id_fk',
  })
  rbacRole?: Relation<Role> | null;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ name: 'display_name', type: 'varchar', length: 150, default: '' })
  displayName!: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  username?: string | null;

  /** Always stored in lowercase (normalized by request validation and UserService). */
  @Column({ type: 'varchar', length: 255 })
  email!: string;

  @Column({ type: 'varchar', length: 30, default: '' })
  phone!: string;

  /**
   * bcrypt hash. Never sent to clients: views pick public fields explicitly.
   * Null for accounts created through SSO, which can't sign in with a password.
   */
  @Column({ name: 'password_hash', type: 'text', nullable: true })
  passwordHash!: string | null;

  /** The identity provider's stable user id (OIDC `sub` claim) once linked to SSO. */
  @Column({ name: 'sso_subject', type: 'varchar', length: 255, nullable: true })
  ssoSubject!: string | null;

  @Column({ type: 'enum', enum: [...USER_ROLES], enumName: 'user_role', default: 'user' })
  role!: UserRole;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'is_staff', type: 'boolean', default: false })
  isStaff!: boolean;

  @Column({ name: 'is_superuser', type: 'boolean', default: false })
  isSuperuser!: boolean;

  @Column({ name: 'last_login', type: 'timestamptz', nullable: true })
  lastLogin?: Date | null;

  @Column({ name: 'token_version', type: 'integer', default: 0 })
  tokenVersion!: number;

  @Column({ name: 'mfa_secret', type: 'text', default: '' })
  mfaSecret!: string;

  @Column({ name: 'mfa_pending_secret', type: 'text', default: '' })
  mfaPendingSecret!: string;

  @Column({ name: 'mfa_enabled', type: 'boolean', default: false })
  mfaEnabled!: boolean;

  @Column({ name: 'mfa_last_counter', type: 'bigint', default: -1 })
  mfaLastCounter!: string;

  @Column({ name: 'recovery_codes', type: 'jsonb', default: [] })
  recoveryCodes!: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => RefreshToken, (token) => token.user)
  refreshTokens?: Relation<RefreshToken[]>;
}
