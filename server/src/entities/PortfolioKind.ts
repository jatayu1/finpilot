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

export enum PortfolioKindScope {
  ASSET = 'ASSET',
  LIABILITY = 'LIABILITY',
}

/**
 * A reusable, owner-defined label that refines the canonical OTHER asset/liability kind.
 * normalizedName is written only by the service and gives PostgreSQL a race-safe,
 * case-insensitive uniqueness key without depending on a database collation extension.
 */
@Entity('portfolio_kind_options')
@Index('UQ_portfolio_kind_owner_scope_normalized', ['userId', 'scope', 'normalizedName'], {
  unique: true,
})
export class PortfolioKindOption {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'enum', enum: PortfolioKindScope })
  scope!: PortfolioKindScope;

  @Column({ type: 'varchar', length: 60 })
  name!: string;

  // Unicode lower-casing can expand a character (for example, capital dotted I), so the
  // normalized key has extra room even though the visible name is capped at 60 characters.
  @Column({ type: 'varchar', length: 160 })
  normalizedName!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
