import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'email_messages' })
@Unique('email_messages_deduplication_key_unique', ['deduplicationKey'])
@Index('email_messages_due_idx', ['sentAt', 'nextAttemptAt'])
export class EmailMessage {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'email_messages_pkey' })
  id!: string;

  @Column({ type: 'varchar', length: 254 })
  recipient!: string;

  @Column({ type: 'varchar', length: 200 })
  subject!: string;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'smallint', default: 0 })
  attempts!: number;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt?: Date | null;

  @Column({ name: 'next_attempt_at', type: 'timestamptz' })
  nextAttemptAt!: Date;

  @Column({ name: 'last_error', type: 'varchar', length: 100, default: '' })
  lastError!: string;

  @Column({ name: 'deduplication_key', type: 'varchar', length: 200, nullable: true })
  deduplicationKey?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
