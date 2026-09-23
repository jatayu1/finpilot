import { Transform } from 'class-transformer';
import {
  Equals,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { NumberGrouping, ThemePreference } from '../entities/User';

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

  // Keep this declared so whitelist validation does not silently discard it. Any supplied value,
  // including null, receives an explicit error directing the caller to the media lifecycle API.
  @ValidateIf((object) => Object.prototype.hasOwnProperty.call(object, 'avatarUrl'))
  @Equals(undefined, {
    message:
      'avatarUrl cannot be changed here; use POST /api/users/me/avatar to upload or DELETE /api/users/me/avatar to remove it.',
  })
  avatarUrl?: unknown;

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

export class UpdatePreferencesDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(NumberGrouping, {
    message: 'numberGrouping must be either INDIAN or INTERNATIONAL.',
  })
  numberGrouping?: NumberGrouping;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ThemePreference, {
    message: 'themePreference must be one of SYSTEM, LIGHT, or DARK.',
  })
  themePreference?: ThemePreference;
}
