import {
  IsOptional,
  IsUUID,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { IsMoney } from '../common/isMoney';
import { isPositive, toStored } from '../utils/money';

function isRealIsoDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

@ValidatorConstraint({ name: 'firstDayOfMonth', async: false })
class FirstDayOfMonthConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && /^\d{4}-\d{2}-01$/.test(value) && isRealIsoDate(value);
  }

  defaultMessage(): string {
    return 'month must be a valid first day of month in YYYY-MM-01 format.';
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
    return 'amountLimit must be greater than 0 and fit numeric(14,2).';
  }
}

export class CreateBudgetDto {
  // Omitted/null means an overall budget. Ownership and EXPENSE-kind checks happen in the service.
  @IsOptional()
  @IsUUID(undefined, { message: 'categoryId must be a valid category id.' })
  categoryId?: string | null;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Validate(FirstDayOfMonthConstraint)
  month!: string;

  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'amountLimit must be a number with at most 2 decimal places.' })
  @Validate(PositiveStoredMoneyConstraint)
  amountLimit!: string;
}

export class UpdateBudgetDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'amountLimit must be a number with at most 2 decimal places.' })
  @Validate(PositiveStoredMoneyConstraint)
  amountLimit?: string;
}
