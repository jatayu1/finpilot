import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AdvisorProfile } from './AdvisorProfile';
import { User } from './User';

export enum ServicePricingType {
  ONE_TIME = 'ONE_TIME',
  RECURRING = 'RECURRING',
}

export enum ServiceInterval {
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
}

@Entity('services')
@Check('"amount" > 0')
@Check(
  `("pricingType" = 'RECURRING' AND "interval" IS NOT NULL) OR (` +
    `"pricingType" = 'ONE_TIME' AND "interval" IS NULL)`,
)
export class Service {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  advisorId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'advisorId' })
  advisor!: User;

  @ManyToOne(() => AdvisorProfile, (profile) => profile.services, {
    createForeignKeyConstraints: false,
  })
  @JoinColumn({ name: 'advisorId', referencedColumnName: 'userId' })
  advisorProfile!: AdvisorProfile;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'enum', enum: ServicePricingType })
  pricingType!: ServicePricingType;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  amount!: string;

  @Column({ type: 'enum', enum: ServiceInterval, nullable: true })
  interval!: ServiceInterval | null;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
