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
import { CreditFacility } from './CreditFacility';

export enum LiabilityKind {
  LOAN = 'LOAN',
  CREDIT_CARD = 'CREDIT_CARD',
  OTHER = 'OTHER',
}

// A manually maintained amount the member owes.
@Entity('liabilities')
@Index(['userId', 'asOf'])
@Index(['kindOptionId'])
@Index(['creditFacilityId'])
@Check('"balance" >= 0')
@Check('"monthlyPayment" IS NULL OR "monthlyPayment" > 0')
@Check('"kindOptionId" IS NULL OR "kind" = \'OTHER\'')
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

  @Column({ type: 'uuid', nullable: true })
  kindOptionId!: string | null;

  @ManyToOne(() => PortfolioKindOption, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'kindOptionId' })
  kindOption!: PortfolioKindOption | null;

  // A credit facility groups this same debt row; it never stores a second used-credit balance.
  // SET NULL preserves debt if the parent is removed by account-cascade cleanup. The public
  // facility-delete service rejects linked rows; unlinking is an explicit non-financial action.
  @Column({ type: 'uuid', nullable: true })
  creditFacilityId!: string | null;

  @ManyToOne(() => CreditFacility, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'creditFacilityId' })
  creditFacility!: CreditFacility | null;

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
