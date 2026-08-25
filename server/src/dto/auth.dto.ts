import { IsEmail, IsString, IsNotEmpty, MinLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

// DTOs = the shape + rules of what the CLIENT may send. The `validate` middleware
// turns req.body into one of these classes and runs class-validator against it,
// rejecting bad input with 400 VALIDATION_ERROR before it reaches any logic.
//
// SECURITY: there is deliberately NO `role` (or `status`, `id`) field here. Even if a
// client sends `"role": "ADMIN"`, it has no field to land in and is ignored — auth.service
// always forces role = MEMBER. This is the mass-assignment guard.

// Trim + lowercase an incoming email so 'Akash@X.com' and ' akash@x.com ' are one account.
// (Runs during class-transformer's plainToInstance in the validate middleware.)
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'A valid email is required.' })
  email!: string;

  // §5: at least 8 characters, with an uppercase, a lowercase, and a digit.
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters.' })
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'Password must include an uppercase letter, a lowercase letter, and a digit.',
  })
  password!: string;

  @IsString()
  @IsNotEmpty({ message: 'Full name is required.' })
  fullName!: string;
}

export class LoginDto {
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'A valid email is required.' })
  email!: string;

  // On login we do NOT re-check strength — an existing password just has to match.
  // We only require that something was sent (bcrypt.compare does the real check).
  @IsString()
  @IsNotEmpty({ message: 'Password is required.' })
  password!: string;
}
