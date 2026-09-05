import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';
import { Service } from './Service';

@Entity('advisor_profiles')
@Index(['isOpenForWork'])
export class AdvisorProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', unique: true })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'varchar', length: 160, default: '' })
  headline!: string;

  @Column({ type: 'text', default: '' })
  bio!: string;

  // Advisor-owned public banner. Local uploads use /uploads/advisor-covers/<random-name>.
  @Column({ type: 'varchar', nullable: true })
  coverImageUrl!: string | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  expertiseTags!: string[];

  @Column({ type: 'boolean', default: false })
  isOpenForWork!: boolean;

  @Column({ type: 'numeric', precision: 3, scale: 2, default: '0.00' })
  ratingAvg!: string;

  @Column({ type: 'int', default: 0 })
  ratingCount!: number;

  // Service.advisorId remains a FK to User as required by the data model. The inverse
  // relation joins that same unique user id without adding a second database constraint.
  @OneToMany(() => Service, (service) => service.advisorProfile)
  services!: Service[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
