import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity({ name: 'notification_preferences' })
@Unique('notification_preferences_user_id_unique', ['userId'])
export class NotificationPreference {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'notification_preferences_pkey' })
  id!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'notification_preferences_user_id_users_id_fk',
  })
  user?: Relation<User>;

  @Column({ name: 'email_enabled', type: 'boolean', default: true })
  emailEnabled!: boolean;

  @Column({ name: 'in_app_enabled', type: 'boolean', default: true })
  inAppEnabled!: boolean;

  @Column({ name: 'leave_updates', type: 'boolean', default: true })
  leaveUpdates!: boolean;

  @Column({ name: 'payroll_updates', type: 'boolean', default: true })
  payrollUpdates!: boolean;

  @Column({ name: 'weekly_digest', type: 'boolean', default: false })
  weeklyDigest!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
