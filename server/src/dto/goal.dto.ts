import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { IsMoney } from '../common/isMoney';
import { GoalStatus } from '../entities/Goal';
import { isPositive, toStored } from '../utils/money';

function isRealIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isRealIsoDate(value);
  }

  defaultMessage(): string {
    return 'targetDate must be a valid date in YYYY-MM-DD format.';
  }
}

@ValidatorConstraint({ name: 'positiveStoredMoney', async: false })
class PositiveStoredMoneyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    try {
      const normalized = toStored(value as string | number);
      const wholeDigits = normalized.split('.')[0].replace('-', '').replace(/^0+/, '').length || 1;
      return isPositive(normalized) && wholeDigits <= 12; // numeric(14,2)
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return 'amount must be greater than 0 and fit numeric(14,2).';
  }
}

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateGoalDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Goal name is required.' })
  @MaxLength(100, { message: 'Goal name is too long (max 100 characters).' })
  name!: string;

  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'targetAmount must be a number with at most 2 decimal places.' })
  @Validate(PositiveStoredMoneyConstraint, {
    message: 'targetAmount must be greater than 0 and fit numeric(14,2).',
  })
  targetAmount!: string;

  @IsOptional()
  @Transform(trimString)
  @Validate(IsoCalendarDateConstraint)
  targetDate?: string | null;
}

export class UpdateGoalDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Goal name cannot be empty.' })
  @MaxLength(100, { message: 'Goal name is too long (max 100 characters).' })
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'targetAmount must be a number with at most 2 decimal places.' })
  @Validate(PositiveStoredMoneyConstraint, {
    message: 'targetAmount must be greater than 0 and fit numeric(14,2).',
  })
  targetAmount?: string;

  // null explicitly clears a deadline; omission leaves it unchanged.
  @IsOptional()
  @Transform(trimString)
  @Validate(IsoCalendarDateConstraint)
  targetDate?: string | null;

  // ACHIEVED is intentionally absent: only completion logic may assign it.
  @IsOptional()
  @IsIn([GoalStatus.ACTIVE, GoalStatus.ARCHIVED], {
    message: 'status must be ACTIVE or ARCHIVED; ACHIEVED is set automatically.',
  })
  status?: GoalStatus.ACTIVE | GoalStatus.ARCHIVED;
}

export class ContributeGoalDto {
  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'amount must be a number with at most 2 decimal places.' })
  @Validate(PositiveStoredMoneyConstraint, {
    message: 'amount must be greater than 0 and fit numeric(14,2).',
  })
  amount!: string;
}
