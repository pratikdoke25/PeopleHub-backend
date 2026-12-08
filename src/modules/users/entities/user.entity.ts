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

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  /** Always stored in lowercase (normalized by request validation and UserService). */
  @Column({ type: 'varchar', length: 255 })
  email!: string;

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

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @OneToMany(() => RefreshToken, (token) => token.user)
  refreshTokens?: Relation<RefreshToken[]>;
}
