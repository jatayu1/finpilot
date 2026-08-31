import 'reflect-metadata'; // must load before any TypeORM decorator is used
import { DataSource } from 'typeorm';
import { env } from './env';
import { User } from '../entities/User';
import { Category } from '../entities/Category';
import { Wallet } from '../entities/Wallet';
import { Transaction } from '../entities/Transaction';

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

  entities: [User, Category, Wallet, Transaction], // I add each entity class here as I build it
});
