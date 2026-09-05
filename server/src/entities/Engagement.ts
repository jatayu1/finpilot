import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Service } from './Service';
import { User } from './User';

export enum EngagementStatus {
  REQUESTED = 'REQUESTED',
  ACTIVE = 'ACTIVE',
  ENDED = 'ENDED',
  REJECTED = 'REJECTED',
}

@Entity('engagements')
@Index(['advisorId', 'status'])
@Index(['memberId', 'status'])
// REJECTED and ENDED are terminal, so a pair may hire again after either. Only the two
// live states count toward BR-10's "one non-ended engagement" rule.
@Index('UQ_engagements_one_live_pair', ['memberId', 'advisorId'], {
  unique: true,
  where: `"status" IN ('REQUESTED', 'ACTIVE')`,
})
export class Engagement {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  memberId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'memberId' })
  member!: User;

  @Column({ type: 'uuid' })
  advisorId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'advisorId' })
  advisor!: User;

  @Column({ type: 'uuid' })
  serviceId!: string;

  // Services are soft-retired, never deleted; RESTRICT preserves what was purchased.
  @ManyToOne(() => Service, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'serviceId' })
  service!: Service;

  @Column({ type: 'enum', enum: EngagementStatus, default: EngagementStatus.REQUESTED })
  status!: EngagementStatus;

  @Column({ type: 'timestamp', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  endedAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
