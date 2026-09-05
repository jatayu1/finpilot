import 'reflect-metadata';
import { AppDataSource } from '../config/data-source';
import { env } from '../config/env';
import { UserRole } from '../entities/User';
import { login } from '../services/auth.service';

interface SeededLogin {
  email: string | undefined;
  password: string | undefined;
  role: UserRole;
}

async function verifySeed(): Promise<void> {
  const accounts: SeededLogin[] = [
    { email: env.adminEmail, password: env.adminPassword, role: UserRole.ADMIN },
    {
      email: 'advisor@finpilot.local',
      password: 'Advisor@12345',
      role: UserRole.ADVISOR,
    },
    {
      email: 'member@finpilot.local',
      password: 'Member@12345',
      role: UserRole.MEMBER,
    },
  ];

  if (accounts.some(({ email, password }) => !email || !password)) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to verify the seeded logins.');
  }

  await AppDataSource.initialize();
  try {
    for (const account of accounts) {
      const result = await login({ email: account.email!, password: account.password! });
      if (result.user.role !== account.role) {
        throw new Error(`Seeded ${account.role} login returned role ${result.user.role}.`);
      }
    }
    console.log('Seed verification passed: ADMIN, ADVISOR, and MEMBER can all log in.');
  } finally {
    await AppDataSource.destroy();
  }
}

verifySeed().catch((error) => {
  console.error('Seed verification failed:', error);
  process.exitCode = 1;
});
