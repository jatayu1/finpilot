import {
  Entity,
  Index,
  Check,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';
import { Wallet } from './Wallet';
import { Category } from './Category';
import { Liability } from './Liability';
import { MonthlyPlan } from './MonthlyPlan';

// What kind of money movement this transaction represents.
export enum TransactionType {
  INCOME = 'INCOME', // money in
  EXPENSE = 'EXPENSE', // money out
  TRANSFER = 'TRANSFER', // move between two of the member's OWN wallets
  ADJUSTMENT = 'ADJUSTMENT', // signed correction to reconcile a wallet to a target balance
}

// The core entity: one recorded money movement in a member's ledger.
@Entity('transactions')
// Indexes for search surface #1 (rule #10). (userId, occurredAt) is composite: it serves the
// main "my transactions, newest first" query AND (via its leftmost column) any filter by userId.
// The single-column indexes speed up "transactions for this wallet/category" and the FK checks.
@Index(['userId', 'occurredAt'])
@Index(['walletId'])
@Index(['categoryId'])
@Index(['liabilityId'])
@Index(['monthlyPlanId', 'scheduleMonth'])
// DB-level guarantee (rule #8 / BR-1): only an ADJUSTMENT may be signed/zero; every other type
// must have a positive amount. A backstop behind the DTO validation — the rule holds even if a
// bug ever bypasses the service.
@Check(`"type" = 'ADJUSTMENT' OR "amount" > 0`)
@Check(`"liabilityId" IS NULL OR "type" = 'EXPENSE'`)
@Check(
  `"monthlyPlanId" IS NULL OR (` +
    `"scheduleMonth" IS NOT NULL AND "type" IN ('INCOME', 'EXPENSE'))`,
)
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  // onDelete CASCADE: deleting a user removes their transactions too.
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'uuid' })
  walletId!: string;

  // onDelete RESTRICT (rule #10 / BR-4): a wallet that still has transactions CANNOT be deleted —
  // the delete is blocked at the DB level and surfaced as a 409. This protects the ledger history.
  @ManyToOne(() => Wallet, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'walletId' })
  wallet!: Wallet;

  // Destination wallet — only set for a TRANSFER.
  @Column({ type: 'uuid', nullable: true })
  toWalletId!: string | null;

  // RESTRICT too — the transfer destination gets the same protection.
  @ManyToOne(() => Wallet, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'toWalletId' })
  toWallet!: Wallet | null;

  // Optional — a transaction may be uncategorised (TRANSFER/ADJUSTMENT usually are).
  @Column({ type: 'uuid', nullable: true })
  categoryId!: string | null;

  // RESTRICT: a category can only be deleted when no transaction references it (per the API spec).
  @ManyToOne(() => Category, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category!: Category | null;

  // Only the liability repayment flow can set this link. If a manual liability is deleted,
  // retain the expense in the ledger and detach it rather than deleting financial history.
  @Column({ type: 'uuid', nullable: true })
  liabilityId!: string | null;

  @ManyToOne(() => Liability, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'liabilityId' })
  liability!: Liability | null;

  // Provenance for an explicitly recorded monthly plan. scheduleMonth is intentionally separate
  // from occurredAt: a September bill can be paid a few days early or late and still satisfy September.
  @Column({ type: 'uuid', nullable: true })
  monthlyPlanId!: string | null;

  @ManyToOne(() => MonthlyPlan, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'monthlyPlanId' })
  monthlyPlan!: MonthlyPlan | null;

  // Stored internally as YYYY-MM-01 and exposed by the API as YYYY-MM.
  @Column({ type: 'date', nullable: true })
  scheduleMonth!: string | null;

  @Column({ type: 'enum', enum: TransactionType })
  type!: TransactionType;

  // Stored numeric(14,2), handled as a decimal string (rule #5) — never a JS float.
  // Always > 0 EXCEPT for ADJUSTMENT (which is signed) — enforced by a CHECK constraint later.
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Column()
  title!: string;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  // Seam for M3's receipt upload — a URL/path to the stored file.
  @Column({ type: 'varchar', nullable: true })
  receiptUrl!: string | null;

  // The date the money actually moved (chosen by the user) — a pure calendar date, separate
  // from createdAt. Postgres `date` comes back as a 'YYYY-MM-DD' string.
  @Column({ type: 'date' })
  occurredAt!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
