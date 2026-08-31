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

// The kinds of account a member can hold money in.
export enum WalletType {
  CASH = 'CASH',
  BANK = 'BANK',
  CARD = 'CARD',
  DIGITAL = 'DIGITAL',
}

// A wallet is one of a member's money accounts (e.g. "HDFC Bank", "Cash", "Paytm").
@Entity('wallets')
export class Wallet {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Every wallet has an owner (unlike Category, there are no "system" wallets).
  @Column({ type: 'uuid' })
  userId!: string;

  // onDelete CASCADE: deleting a user removes their wallets with them.
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column()
  name!: string;

  @Column({ type: 'enum', enum: WalletType })
  type!: WalletType;

  // ⚠️ SYSTEM-MAINTAINED, READ-ONLY via the API (rule #4 / BR-2). The balance is DERIVED from
  // this wallet's transactions and only ever changed by the ledger logic inside a DB transaction
  // (income / expense / transfer / adjustment) — NEVER set directly from client input.
  // Typed as `string` because Postgres numeric/decimal comes back as a string, and money is
  // handled as a decimal string in code (rule #5) — never a JS float.
  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  balance!: string;

  // ISO-4217 currency code (e.g. INR, USD) — always 3 characters.
  @Column({ type: 'char', length: 3 })
  currency!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
