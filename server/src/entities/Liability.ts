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

export enum LiabilityKind {
  LOAN = 'LOAN',
  CREDIT_CARD = 'CREDIT_CARD',
  OTHER = 'OTHER',
}

// A manually maintained amount the member owes.
@Entity('liabilities')
@Index(['userId', 'asOf'])
@Check('"balance" >= 0')
@Check('"monthlyPayment" IS NULL OR "monthlyPayment" > 0')
export class Liability {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'enum', enum: LiabilityKind })
  kind!: LiabilityKind;

  // Liabilities use the owner's base currency. PostgreSQL returns numeric values as strings.
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  balance!: string;

  // Optional target used by the manual MONTHLY repayment action.
  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  monthlyPayment!: string | null;

  @Column({ type: 'date' })
  asOf!: string;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
