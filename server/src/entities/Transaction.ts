import {
  Entity,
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

// What kind of money movement this transaction represents.
export enum TransactionType {
  INCOME = 'INCOME', // money in
  EXPENSE = 'EXPENSE', // money out
  TRANSFER = 'TRANSFER', // move between two of the member's OWN wallets
  ADJUSTMENT = 'ADJUSTMENT', // signed correction to reconcile a wallet to a target balance
}

// The core entity: one recorded money movement in a member's ledger.
// NOTE: the @ManyToOne relations + onDelete rules, the @Index-es, and the amount>0 CHECK
// constraint are added in the next steps — this file is the field/column shape only.
@Entity('transactions')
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
