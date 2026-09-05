import {
  Entity,
  Index,
  Unique,
  Check,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';
import { Category } from './Category';

// A monthly expense limit. A null categoryId means the limit covers every EXPENSE category.
@Entity('budgets')
@Unique(['userId', 'categoryId', 'month'])
// PostgreSQL treats NULLs as distinct in a normal UNIQUE constraint. This partial index closes
// that gap so an owner can have only one overall (categoryId NULL) budget for a given month.
@Index('UQ_budgets_owner_overall_month', ['userId', 'month'], {
  unique: true,
  where: '"categoryId" IS NULL',
})
@Check('"amountLimit" > 0')
export class Budget {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // NULL is the overall monthly budget. Category deletion is restricted while a budget uses it.
  @Column({ type: 'uuid', nullable: true })
  categoryId!: string | null;

  @ManyToOne(() => Category, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'categoryId' })
  category!: Category | null;

  // Stored as YYYY-MM-01. PostgreSQL date columns are represented as strings by the pg driver.
  @Column({ type: 'date' })
  month!: string;

  // Computed spent/remaining values are deliberately not columns; only the configured limit is.
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amountLimit!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
