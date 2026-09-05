import {
  Entity,
  Check,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';

export enum GoalStatus {
  ACTIVE = 'ACTIVE',
  ACHIEVED = 'ACHIEVED',
  ARCHIVED = 'ARCHIVED',
}

// A member-owned savings target. ACHIEVED is maintained by goal.service, never client-selected.
@Entity('goals')
@Check('"targetAmount" > 0')
@Check('"savedAmount" >= 0')
export class Goal {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ length: 100 })
  name!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  targetAmount!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  savedAmount!: string;

  @Column({ type: 'date', nullable: true })
  targetDate!: string | null;

  @Column({ type: 'enum', enum: GoalStatus, default: GoalStatus.ACTIVE })
  status!: GoalStatus;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
