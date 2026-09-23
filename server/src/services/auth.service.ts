import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/data-source';
import { NumberGrouping, ThemePreference, User, UserRole, UserStatus } from '../entities/User';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { env } from '../config/env';
import { ConflictError, UnauthenticatedError } from '../common/AppError';

// The User table's read/write helper. A function (not a top-level const) so it's
// resolved lazily — after AppDataSource.initialize() has run in server.ts.
const userRepo = () => AppDataSource.getRepository(User);

function postgresCode(error: unknown): string | undefined {
  const candidate = error as { code?: string; driverError?: { code?: string } };
  return candidate.code ?? candidate.driverError?.code;
}

// What register accepts (already checked by RegisterDto at the route boundary).
interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
}

// The safe user shape returned to clients — deliberately WITHOUT passwordHash.
export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  baseCurrency: string;
  numberGrouping: NumberGrouping;
  themePreference: ThemePreference;
  avatarUrl: string | null;
}

// Never hand a raw User (which carries passwordHash) back to the controller/client.
function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    baseCurrency: user.baseCurrency,
    numberGrouping: user.numberGrouping,
    themePreference: user.themePreference,
    avatarUrl: user.avatarUrl,
  };
}

// Sign a JWT carrying the user id (sub) and role. authenticate() will still reload
// the fresh user from the DB on every request (rule #6), so the role in the token is
// only a convenience — never the source of truth.
function signToken(user: User): string {
  // @types/jsonwebtoken v9 types `expiresIn` as a template-literal union (from `ms`);
  // our env value is a plain string, so we assert the options object's type.
  const options = { expiresIn: env.jwtExpiresIn } as jwt.SignOptions;
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, options);
}

// Register a brand-new MEMBER and return the safe user + a JWT.
export async function register(input: RegisterInput): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();

  // Friendly duplicate check (the DB's unique index on email is the final backstop).
  const existing = await userRepo().findOne({ where: { email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists.');
  }

  // Store the bcrypt hash, never the plaintext. Cost comes from BCRYPT_ROUNDS.
  const passwordHash = await bcrypt.hash(input.password, env.bcryptRounds);

  // role/status are set HERE, never taken from the caller — this is what makes it
  // impossible to self-register as ADVISOR or ADMIN.
  const user = userRepo().create({
    email,
    passwordHash,
    fullName: input.fullName,
    role: UserRole.MEMBER,
    status: UserStatus.ACTIVE,
  });
  try {
    await userRepo().save(user);
  } catch (error) {
    // The friendly lookup above can race with another registration. The database's unique
    // constraint is authoritative, so translate its violation into the same public 409.
    if (postgresCode(error) === '23505') {
      throw new ConflictError('An account with this email already exists.');
    }
    throw error;
  }

  return { user: toPublicUser(user), token: signToken(user) };
}

// What login accepts (already checked by LoginDto at the route boundary).
interface LoginInput {
  email: string;
  password: string;
}

// Verify credentials and return the safe user + a fresh JWT.
export async function login(input: LoginInput): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();

  const user = await userRepo().findOne({ where: { email } });

  // ONE generic error for both "no such email" AND "wrong password" — so the response
  // never reveals which emails are registered (prevents user enumeration).
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new UnauthenticatedError('Invalid email or password.');
  }

  return { user: toPublicUser(user), token: signToken(user) };
}

// Logout is a stateless no-op: with JWT the server holds no session, so there is nothing
// to invalidate here — the CLIENT discards its token. This exists for API symmetry (and as
// a seam if token revocation / refresh tokens are ever added).
export function logout(): { message: string } {
  return { message: 'Logged out.' };
}

// Return the current user's public profile (for the frontend to hydrate on load).
// M5 computes hasAdvisorProfile from the real 1:1 row; the frontend uses it to reveal
// provider navigation immediately after approval, without requiring another login.
export async function me(userId: string): Promise<PublicUser & { hasAdvisorProfile: boolean }> {
  const user = await userRepo().findOne({ where: { id: userId } });

  // Defensive: authenticate() normally guarantees the user exists, so this only fires
  // if the account was deleted after the token was issued → force a re-login.
  if (!user) {
    throw new UnauthenticatedError('Your account no longer exists.');
  }

  const hasAdvisorProfile = await AppDataSource.getRepository(AdvisorProfile).exists({
    where: { userId },
  });
  return { ...toPublicUser(user), hasAdvisorProfile };
}
