import 'reflect-metadata'; // must load before any TypeORM decorator is used
import { DataSource } from 'typeorm';
import { env } from './env';
import { User } from '../entities/User';
import { Category } from '../entities/Category';
import { Wallet } from '../entities/Wallet';
import { Transaction } from '../entities/Transaction';
import { Budget } from '../entities/Budget';
import { Goal } from '../entities/Goal';
import { AdvisorApplication } from '../entities/AdvisorApplication';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Service } from '../entities/Service';
import { Engagement } from '../entities/Engagement';
import { Payment } from '../entities/Payment';
import { Recommendation } from '../entities/Recommendation';
import { Review } from '../entities/Review';
import { Report } from '../entities/Report';
import { Asset } from '../entities/Asset';
import { Liability } from '../entities/Liability';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { PortfolioKindOption } from '../entities/PortfolioKind';
import { Notification } from '../entities/Notification';
import { CreditFacility } from '../entities/CreditFacility';

// The single database connection for the whole app.
// Services get their repositories (table read/write helpers) from this.
export const AppDataSource = new DataSource({
  type: 'postgres',
  url: env.databaseUrl, // postgres://postgres:...@localhost:5432/finpilot

  // DEV ONLY: TypeORM reads my entity classes and creates/updates the tables to match.
  // This is the college's "no manual table creation" rule. Turned OFF in production
  // so it can never accidentally change a real schema.
  synchronize: env.nodeEnv !== 'production',

  logging: env.nodeEnv === 'development', // print the SQL it runs (useful while learning)

  entities: [
    User,
    Category,
    Wallet,
    Transaction,
    Budget,
    Goal,
    AdvisorApplication,
    AdvisorProfile,
    Service,
    Engagement,
    Payment,
    Recommendation,
    Review,
    Report,
    Asset,
    Liability,
    MonthlyPlan,
    PortfolioKindOption,
    Notification,
    CreditFacility,
  ],
});
