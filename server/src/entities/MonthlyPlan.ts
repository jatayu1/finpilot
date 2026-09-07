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
import { Category } from './Category';
import { Liability } from './Liability';
import { User } from './User';
import { Wallet } from './Wallet';

export enum MonthlyPlanType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
}

export enum MonthlyPlanKind {
  SALARY = 'SALARY',
  EMI = 'EMI',
  SUBSCRIPTION = 'SUBSCRIPTION',
  BILL = 'BILL',
  OTHER = 'OTHER',
}

// A member's expected monthly cash movement. It does not move money by itself; a Transaction is
// created only when the member explicitly records the plan for a month.
@Entity('monthly_plans')
@Index(['userId', 'type', 'isActive'])
@Index(['userId', 'startMonth'])
@Index('UQ_monthly_plans_liability', ['liabilityId'], {
  unique: true,
  where: '"liabilityId" IS NOT NULL',
})
@Check('"amount" > 0')
@Check('"dueDay" >= 1 AND "dueDay" <= 31')
@Check('"endMonth" IS NULL OR "endMonth" >= "startMonth"')
@Check(`"kind" <> 'SALARY' OR "type" = 'INCOME'`)
@Check(`"kind" NOT IN ('EMI', 'SUBSCRIPTION', 'BILL') OR "type" = 'EXPENSE'`)
@Check(`"liabilityId" IS NULL OR ("type" = 'EXPENSE' AND "kind" = 'EMI')`)
export class MonthlyPlan {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'enum', enum: MonthlyPlanType })
  type!: MonthlyPlanType;

  @Column({ type: 'enum', enum: MonthlyPlanKind })
  kind!: MonthlyPlanKind;

  @Column({ type: 'varchar', length: 120 })
  title!: string;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: 'smallint' })
  dueDay!: number;

  // Stored as the first calendar day of each boundary month (YYYY-MM-01).
  @Column({ type: 'date' })
  startMonth!: string;

  @Column({ type: 'date', nullable: true })
  endMonth!: string | null;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'uuid', nullable: true })
  defaultWalletId!: string | null;

  @ManyToOne(() => Wallet, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'defaultWalletId' })
  defaultWallet!: Wallet | null;

  @Column({ type: 'uuid', nullable: true })
  categoryId!: string | null;

  @ManyToOne(() => Category, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'categoryId' })
  category!: Category | null;

  @Column({ type: 'uuid', nullable: true })
  liabilityId!: string | null;

  @ManyToOne(() => Liability, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'liabilityId' })
  liability!: Liability | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
