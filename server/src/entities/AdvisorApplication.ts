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
import { User } from './User';

export enum AdvisorApplicationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

@Entity('advisor_applications')
@Index('UQ_advisor_applications_one_pending', ['userId'], {
  unique: true,
  where: `"status" = 'PENDING'`,
})
export class AdvisorApplication {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'text' })
  pitch!: string;

  @Column({
    type: 'enum',
    enum: AdvisorApplicationStatus,
    default: AdvisorApplicationStatus.PENDING,
  })
  status!: AdvisorApplicationStatus;

  @Column({ type: 'uuid', nullable: true })
  reviewedByAdminId!: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewedByAdminId' })
  reviewedByAdmin!: User | null;

  @Column({ type: 'timestamp', nullable: true })
  decidedAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
