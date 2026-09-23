import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from './User';

export enum NotificationKind {
  RECOMMENDATION = 'RECOMMENDATION',
  BUDGET = 'BUDGET',
  ENGAGEMENT = 'ENGAGEMENT',
  APPLICATION = 'APPLICATION',
  REPORT = 'REPORT',
}

@Entity('notifications')
@Index(['userId', 'isRead', 'createdAt'])
@Index(['userId', 'createdAt'])
@Index(['userId', 'dedupKey'], { unique: true })
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'enum', enum: NotificationKind })
  kind!: NotificationKind;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'text' })
  body!: string;

  // Only server-generated internal app paths, never a user-supplied external URL.
  @Column({ type: 'varchar', length: 500, nullable: true })
  link!: string | null;

  @Column({ type: 'boolean', default: false })
  isRead!: boolean;

  // Internal event identity. Null permits repeated independent alerts; a supplied key
  // makes retries/concurrent attempts create at most one alert for this recipient.
  @Column({ type: 'varchar', length: 255, nullable: true })
  dedupKey!: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}
