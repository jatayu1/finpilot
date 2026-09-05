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
import { Engagement } from './Engagement';
import { User } from './User';

export enum RecommendationTopic {
  SPENDING = 'SPENDING',
  SAVING = 'SAVING',
  BUDGET = 'BUDGET',
  GOAL = 'GOAL',
  DEBT = 'DEBT',
  OTHER = 'OTHER',
}

export enum RecommendationStatus {
  OPEN = 'OPEN',
  COMPLETED = 'COMPLETED',
  DISMISSED = 'DISMISSED',
}

@Entity('recommendations')
@Index(['engagementId'])
@Index(['memberId', 'status'])
@Index(['advisorId', 'status'])
export class Recommendation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  engagementId!: string;

  @ManyToOne(() => Engagement, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'engagementId' })
  engagement!: Engagement;

  @Column({ type: 'uuid' })
  advisorId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'advisorId' })
  advisor!: User;

  @Column({ type: 'uuid' })
  memberId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'memberId' })
  member!: User;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'enum', enum: RecommendationTopic })
  topic!: RecommendationTopic;

  @Column({
    type: 'enum',
    enum: RecommendationStatus,
    default: RecommendationStatus.OPEN,
  })
  status!: RecommendationStatus;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
