import 'reflect-metadata'; // load once, first, at the true entry point
import app from './app';
import { AppDataSource } from './config/data-source';
import { env } from './config/env';

async function start() {
  try {
    // 1. Connect to Postgres. In dev, synchronize also builds tables from entities.
    await AppDataSource.initialize();
    console.log('✅ Database connected');

    // 2. Start listening — THIS keeps the process alive (no more "clean exit").
    app.listen(env.port, () => {
      console.log(`✅ Server running on http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1); // fail fast if the DB won't connect
  }
}

start();
