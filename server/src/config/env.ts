import dotenv from 'dotenv';

// Load the .env file into process.env. This must run before we read any variable.
dotenv.config();

// Helper: return a required variable, or stop the whole server with a clear message.
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Missing required environment variable: ${name}`);
    process.exit(1); // fail fast — never run a half-configured server
  }
  return value;
}

// One typed config object the rest of the app imports (never process.env directly).
export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '1d',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5176',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  receiptMaxBytes: (Number(process.env.RECEIPT_MAX_MB) || 5) * 1024 * 1024,
  avatarMaxBytes: (Number(process.env.AVATAR_MAX_MB) || 3) * 1024 * 1024,
  advisorCoverMaxBytes: (Number(process.env.ADVISOR_COVER_MAX_MB) || 5) * 1024 * 1024,

  // Admin seed credentials — used ONLY by `npm run seed`, not for normal server operation,
  // so they're optional here (seed.ts checks they exist before using them).
  adminEmail: process.env.ADMIN_EMAIL,
  adminPassword: process.env.ADMIN_PASSWORD,
  adminName: process.env.ADMIN_NAME,
};
