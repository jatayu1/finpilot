import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

// The three roles. Stored as readable strings in a Postgres enum so the DB
// itself rejects any value outside these three. Everyone registers as MEMBER;
// ADVISOR/ADMIN are granted, never self-chosen. The allow-set roleGuard (M1)
// decides who may reach what — this field is just the label.
export enum UserRole {
  MEMBER = 'MEMBER',
  ADVISOR = 'ADVISOR',
  ADMIN = 'ADMIN',
}

// ACTIVE users can use the app; a SUSPENDED user is blocked by `authenticate`
// on their very next request (rule #6 reloads the fresh row from the DB, so a
// suspension takes effect with no re-login needed).
export enum UserStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum NumberGrouping {
  INDIAN = 'INDIAN',
  INTERNATIONAL = 'INTERNATIONAL',
}

export enum ThemePreference {
  SYSTEM = 'SYSTEM',
  LIGHT = 'LIGHT',
  DARK = 'DARK',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Stored lowercased by auth.service so login is case-insensitive.
  // `unique: true` creates a UNIQUE INDEX in Postgres — that IS the "unique index on email".
  @Column({ unique: true })
  email!: string;

  // The bcrypt hash string ($2b$...), never the plaintext password.
  @Column()
  passwordHash!: string;

  @Column()
  fullName!: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.MEMBER })
  role!: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.ACTIVE })
  status!: UserStatus;

  // ISO-4217 currency code (e.g. INR, USD) — always 3 characters.
  @Column({ type: 'char', length: 3, default: 'INR' })
  baseCurrency!: string;

  @Column({ type: 'enum', enum: NumberGrouping, default: NumberGrouping.INDIAN })
  numberGrouping!: NumberGrouping;

  @Column({ type: 'enum', enum: ThemePreference, default: ThemePreference.SYSTEM })
  themePreference!: ThemePreference;

  // Optional profile picture; null until the user sets one.
  @Column({ type: 'varchar', nullable: true })
  avatarUrl!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
