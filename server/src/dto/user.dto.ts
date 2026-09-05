import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const normalizeCurrency = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class UpdateMeDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'fullName cannot be empty.' })
  @MaxLength(120, { message: 'fullName is too long (max 120 characters).' })
  fullName?: string;

  // null clears the avatar. Permit HTTPS/HTTP URLs and this app's local v1 upload URLs only.
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(2048, { message: 'avatarUrl is too long.' })
  @Matches(/^(https?:\/\/|\/uploads\/)/i, {
    message: 'avatarUrl must be an HTTP(S) URL or a local /uploads/ URL.',
  })
  avatarUrl?: string | null;

  @IsOptional()
  @Transform(normalizeCurrency)
  @Matches(/^[A-Z]{3}$/, { message: 'baseCurrency must be a 3-letter ISO code.' })
  baseCurrency?: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'currentPassword is required.' })
  currentPassword!: string;

  @IsString()
  @MinLength(8, { message: 'New password must be at least 8 characters.' })
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'New password must include an uppercase letter, a lowercase letter, and a digit.',
  })
  newPassword!: string;
}
