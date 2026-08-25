import 'reflect-metadata';
import bcrypt from 'bcryptjs';
import { AppDataSource } from '../config/data-source';
import { User, UserRole, UserStatus } from '../entities/User';
import { env } from '../config/env';

// Creates the single ADMIN account from env (ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME).
// Idempotent: if that admin already exists, it does nothing. The admin is ONLY ever created
// here — never via /register — so nobody can self-register as an admin.
// Run with:  npm run seed
async function seed() {
  const email = env.adminEmail?.trim().toLowerCase();
  const password = env.adminPassword;
  const fullName = env.adminName;
  if (!email || !password || !fullName) {
    throw new Error('Missing ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME in .env');
  }

  await AppDataSource.initialize();
  const userRepo = AppDataSource.getRepository(User);

  try {
    // Idempotent guard: only create the admin if it isn't already there.
    const existing = await userRepo.findOne({ where: { email } });
    if (existing) {
      console.log(`✅ Admin already exists (${email}) — nothing to do.`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
    const admin = userRepo.create({
      email,
      passwordHash,
      fullName,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
    });
    await userRepo.save(admin);
    console.log(`✅ Admin created: ${email}`);
  } finally {
    await AppDataSource.destroy(); // close the DB connection so the script exits cleanly
  }
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
