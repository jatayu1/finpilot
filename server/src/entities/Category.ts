import {
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';

// INCOME categories tag money coming in; EXPENSE categories tag money going out.
export enum CategoryKind {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
}

// A category groups transactions (e.g. "Groceries", "Salary"). Two flavours:
//   • SYSTEM  — userId NULL, isSystem true: built-in, shared by everyone (seeded).
//   • CUSTOM  — owned by one user (userId set): created by that member.
@Entity('categories')
@Unique(['userId', 'name', 'kind']) // no duplicate name+kind per owner
// A normal PostgreSQL unique constraint treats NULLs as distinct. This closes that gap for
// shared system categories (userId IS NULL), which admins manage later in M9.
@Index('UQ_categories_system_name_kind', ['name', 'kind'], {
  unique: true,
  where: '"userId" IS NULL',
})
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Owner of a CUSTOM category; NULL for a SYSTEM category. Exposed as the FK column for the
  // `user` relation below (so we can filter by userId without joining).
  @Column({ type: 'uuid', nullable: true })
  userId!: string | null;

  // onDelete CASCADE: deleting a user removes their custom categories with them.
  // Nullable so system rows (userId NULL) have no owner.
  @ManyToOne(() => User, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User | null;

  @Column()
  name!: string;

  @Column({ type: 'enum', enum: CategoryKind })
  kind!: CategoryKind;

  // Note: there is no `isSystem` column — it's derived (`userId === null`) in the API response,
  // so there's a single source of truth (userId) and no flag to keep in sync.

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
