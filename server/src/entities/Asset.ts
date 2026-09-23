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
import { PortfolioKindOption } from './PortfolioKind';

export enum AssetKind {
  PROPERTY = 'PROPERTY',
  VEHICLE = 'VEHICLE',
  INVESTMENT = 'INVESTMENT',
  OTHER = 'OTHER',
}

// A manually valued item the member owns that is not a spendable wallet.
@Entity('assets')
@Index(['userId', 'asOf'])
@Index(['kindOptionId'])
@Check('"value" >= 0')
@Check('"kindOptionId" IS NULL OR "kind" = \'OTHER\'')
export class Asset {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'enum', enum: AssetKind })
  kind!: AssetKind;

  @Column({ type: 'uuid', nullable: true })
  kindOptionId!: string | null;

  @ManyToOne(() => PortfolioKindOption, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'kindOptionId' })
  kindOption!: PortfolioKindOption | null;

  // Assets use the owner's base currency. PostgreSQL returns numeric values as strings.
  @Column({ type: 'numeric', precision: 14, scale: 2 })
  value!: string;

  @Column({ type: 'date' })
  asOf!: string;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
