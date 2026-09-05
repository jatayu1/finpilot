import {
  Check,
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

export enum PaymentType {
  ONE_TIME = 'ONE_TIME',
  RECURRING = 'RECURRING',
}

export enum PaymentStatus {
  SIMULATED_PAID = 'SIMULATED_PAID',
  SCHEDULED = 'SCHEDULED',
  REFUNDED_SIM = 'REFUNDED_SIM',
  FAILED_SIM = 'FAILED_SIM',
}

@Entity('payments')
@Index(['engagementId'])
@Index(['memberId'])
@Index(['advisorId'])
@Check('"amount" > 0')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  engagementId!: string;

  @ManyToOne(() => Engagement, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'engagementId' })
  engagement!: Engagement;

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

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: 'enum', enum: PaymentType })
  type!: PaymentType;

  @Column({ type: 'enum', enum: PaymentStatus, default: PaymentStatus.SIMULATED_PAID })
  status!: PaymentStatus;

  // Reserved for recurring billing in a later version; deliberately unused in v1.
  @Column({ type: 'date', nullable: true })
  nextChargeAt!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  paidAt!: Date | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
