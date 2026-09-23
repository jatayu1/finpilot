import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Max,
  Min,
  Validate,
  ValidateIf,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IsMoney } from '../common/isMoney';
import { AssetKind } from '../entities/Asset';
import { LiabilityKind } from '../entities/Liability';
import { PortfolioKindScope } from '../entities/PortfolioKind';
import { isPositive, toStored } from '../utils/money';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const moneyString = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? value.toString() : value;

// Portfolio dates are calendar dates, so "today" follows the project's India timezone rather
// than the server process/UTC date. Keeping this helper here lets DTO and service validation share
// one boundary while tests can exercise the midnight rollover with an explicit instant.
export const PORTFOLIO_TIME_ZONE = 'Asia/Kolkata';

const portfolioDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PORTFOLIO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function portfolioToday(now = new Date()): string {
  const parts = Object.fromEntries(
    portfolioDateFormatter
      .formatToParts(now)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function isValidPortfolioAsOfDate(value: unknown, now = new Date()): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  return value <= portfolioToday(now);
}

@ValidatorConstraint({ name: 'nonNegativePortfolioMoney', async: false })
class NonNegativePortfolioMoneyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    try {
      return !toStored(value as string | number).startsWith('-');
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be non-negative and fit numeric(14,2).`;
  }
}

@ValidatorConstraint({ name: 'positivePortfolioMoney', async: false })
class PositivePortfolioMoneyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    try {
      return isPositive(toStored(value as string | number));
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be greater than 0 and fit numeric(14,2).`;
  }
}

@ValidatorConstraint({ name: 'portfolioAsOfDate', async: false })
class PortfolioAsOfDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidPortfolioAsOfDate(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid YYYY-MM-DD date that is not in the future.`;
  }
}

export class PortfolioKindListQueryDto {
  @IsOptional()
  @IsEnum(PortfolioKindScope, { message: 'scope must be ASSET or LIABILITY.' })
  scope?: PortfolioKindScope;
}

export class CreatePortfolioKindDto {
  @IsEnum(PortfolioKindScope, { message: 'scope must be ASSET or LIABILITY.' })
  scope!: PortfolioKindScope;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Portfolio kind name is required.' })
  @MaxLength(60, { message: 'Portfolio kind name is too long (max 60 characters).' })
  name!: string;
}

export class UpdatePortfolioKindDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Portfolio kind name is required.' })
  @MaxLength(60, { message: 'Portfolio kind name is too long (max 60 characters).' })
  name!: string;
}

export class CreateAssetDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Asset name is required.' })
  @MaxLength(100, { message: 'Asset name is too long (max 100 characters).' })
  name!: string;

  @IsEnum(AssetKind, {
    message: 'kind must be PROPERTY, VEHICLE, INVESTMENT or OTHER.',
  })
  kind!: AssetKind;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'kindOptionId must be a valid portfolio kind id.' })
  kindOptionId?: string | null;

  @Transform(moneyString)
  @IsMoney({ message: 'value must be a number with at most 2 decimal places.' })
  @Validate(NonNegativePortfolioMoneyConstraint)
  value!: string;

  @Transform(trim)
  @Validate(PortfolioAsOfDateConstraint)
  asOf!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class UpdateAssetDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Asset name cannot be empty.' })
  @MaxLength(100, { message: 'Asset name is too long (max 100 characters).' })
  name?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AssetKind, {
    message: 'kind must be PROPERTY, VEHICLE, INVESTMENT or OTHER.',
  })
  kind?: AssetKind;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'kindOptionId must be a valid portfolio kind id.' })
  kindOptionId?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(moneyString)
  @IsMoney({ message: 'value must be a number with at most 2 decimal places.' })
  @Validate(NonNegativePortfolioMoneyConstraint)
  value?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @Validate(PortfolioAsOfDateConstraint)
  asOf?: string;

  // Explicit null (or a trimmed empty string) clears a note; omission leaves it unchanged.
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class CreateLiabilityDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Liability name is required.' })
  @MaxLength(100, { message: 'Liability name is too long (max 100 characters).' })
  name!: string;

  @IsEnum(LiabilityKind, { message: 'kind must be LOAN, CREDIT_CARD or OTHER.' })
  kind!: LiabilityKind;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'kindOptionId must be a valid portfolio kind id.' })
  kindOptionId?: string | null;

  @Transform(moneyString)
  @IsMoney({ message: 'balance must be a number with at most 2 decimal places.' })
  @Validate(NonNegativePortfolioMoneyConstraint)
  balance!: string;

  @IsOptional()
  @Transform(moneyString)
  @IsMoney({ message: 'monthlyPayment must be a number with at most 2 decimal places.' })
  @Validate(PositivePortfolioMoneyConstraint)
  monthlyPayment?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value !== '' ? Number(value) : value))
  @IsInt({ message: 'monthlyPaymentDueDay must be an integer.' })
  @Min(1)
  @Max(31)
  monthlyPaymentDueDay?: number | null;

  @Transform(trim)
  @Validate(PortfolioAsOfDateConstraint)
  asOf!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class UpdateLiabilityDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Liability name cannot be empty.' })
  @MaxLength(100, { message: 'Liability name is too long (max 100 characters).' })
  name?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(LiabilityKind, { message: 'kind must be LOAN, CREDIT_CARD or OTHER.' })
  kind?: LiabilityKind;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'kindOptionId must be a valid portfolio kind id.' })
  kindOptionId?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(moneyString)
  @IsMoney({ message: 'balance must be a number with at most 2 decimal places.' })
  @Validate(NonNegativePortfolioMoneyConstraint)
  balance?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(moneyString)
  @IsMoney({ message: 'monthlyPayment must be a number with at most 2 decimal places.' })
  @Validate(PositivePortfolioMoneyConstraint)
  monthlyPayment?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value !== '' ? Number(value) : value))
  @IsInt({ message: 'monthlyPaymentDueDay must be an integer.' })
  @Min(1)
  @Max(31)
  monthlyPaymentDueDay?: number | null;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @Validate(PortfolioAsOfDateConstraint)
  asOf?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export enum LiabilityPaymentMode {
  MONTHLY = 'MONTHLY',
  CUSTOM = 'CUSTOM',
  FULL = 'FULL',
}

@ValidatorConstraint({ name: 'liabilityPaymentAmount', async: false })
class LiabilityPaymentAmountConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const { mode } = args.object as LiabilityPaymentDto;
    if (mode !== LiabilityPaymentMode.CUSTOM) return value === undefined;
    try {
      return isPositive(toStored(value as string | number));
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    const { mode } = args.object as LiabilityPaymentDto;
    return mode === LiabilityPaymentMode.CUSTOM
      ? 'amount is required for CUSTOM and must be greater than 0 and fit numeric(14,2).'
      : 'amount is only allowed when mode is CUSTOM.';
  }
}

export class LiabilityPaymentDto {
  @IsEnum(LiabilityPaymentMode, { message: 'mode must be MONTHLY, CUSTOM or FULL.' })
  mode!: LiabilityPaymentMode;

  @IsUUID(undefined, { message: 'walletId must be a valid wallet id.' })
  walletId!: string;

  @Transform(moneyString)
  @Validate(LiabilityPaymentAmountConstraint)
  amount?: string;

  @Transform(trim)
  @Validate(PortfolioAsOfDateConstraint)
  occurredAt!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class LiabilityPaymentParamsDto {
  @IsUUID(undefined, { message: 'id must be a valid UUID.' })
  id!: string;

  @IsUUID(undefined, { message: 'transactionId must be a valid UUID.' })
  transactionId!: string;
}
