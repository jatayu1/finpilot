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
import { User } from './User';

export enum CreditFacilityKind {
  CREDIT_CARD = 'CREDIT_CARD',
  PAY_LATER = 'PAY_LATER',
  CREDIT_LINE = 'CREDIT_LINE',
  OTHER = 'OTHER',
}

export enum CreditFacilityStatus {
  ACTIVE = 'ACTIVE',
  FROZEN = 'FROZEN',
  CLOSED = 'CLOSED',
}

// A borrowing limit, not a cash account. Used credit is derived from linked liabilities;
// never keep a second mutable balance here that could drift when a payment is reversed.
@Entity('credit_facilities')
@Index(['userId', 'status'])
@Check('"creditLimit" > 0')
@Check('"statementDay" IS NULL OR ("statementDay" >= 1 AND "statementDay" <= 31)')
@Check('"paymentDueDay" IS NULL OR ("paymentDueDay" >= 1 AND "paymentDueDay" <= 31)')
export class CreditFacility {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  provider!: string | null;

  @Column({ type: 'enum', enum: CreditFacilityKind })
  kind!: CreditFacilityKind;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  creditLimit!: string;

  @Column({ type: 'enum', enum: CreditFacilityStatus, default: CreditFacilityStatus.ACTIVE })
  status!: CreditFacilityStatus;

  // Informational statement dates only; individual EMI plans hold their actual due dates.
  @Column({ type: 'smallint', nullable: true })
  statementDay!: number | null;

  @Column({ type: 'smallint', nullable: true })
  paymentDueDay!: number | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
