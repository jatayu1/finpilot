import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IsMoney } from '../common/isMoney';
import { LiabilityKind } from '../entities/Liability';
import { MonthlyPlanKind, MonthlyPlanType } from '../entities/MonthlyPlan';
import { isPositive, toStored } from '../utils/money';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const moneyString = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? value.toString() : value;

export function isValidPlanMonth(value: unknown): value is string {
  return typeof value === 'string' && /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(value);
}

@ValidatorConstraint({ name: 'monthlyPlanMonth', async: false })
class MonthlyPlanMonthConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidPlanMonth(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid month in YYYY-MM format.`;
  }
}

@ValidatorConstraint({ name: 'positiveMonthlyPlanMoney', async: false })
class PositiveMonthlyPlanMoneyConstraint implements ValidatorConstraintInterface {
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

export enum MonthlyPlanLiabilityMode {
  EXISTING = 'EXISTING',
  CREATE = 'CREATE',
}

export enum MonthlyPlanRecordMode {
  SCHEDULED = 'SCHEDULED',
  CUSTOM = 'CUSTOM',
  FULL = 'FULL',
}

export class MonthlyPlanQueryDto {
  @IsOptional()
  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  month?: string;
}

export class CreateMonthlyPlanDto {
  @IsEnum(MonthlyPlanType, { message: 'type must be INCOME or EXPENSE.' })
  type!: MonthlyPlanType;

  @IsEnum(MonthlyPlanKind, {
    message: 'kind must be SALARY, EMI, SUBSCRIPTION, BILL or OTHER.',
  })
  kind!: MonthlyPlanKind;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'title is required.' })
  @MaxLength(120, { message: 'title is too long (max 120 characters).' })
  title!: string;

  @Transform(moneyString)
  @IsMoney({ message: 'amount must be a number with at most 2 decimal places.' })
  @Validate(PositiveMonthlyPlanMoneyConstraint)
  amount!: string;

  @Type(() => Number)
  @IsInt({ message: 'dueDay must be an integer.' })
  @Min(1)
  @Max(31)
  dueDay!: number;

  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  startMonth!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  endMonth?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean.' })
  isActive?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'defaultWalletId must be a valid wallet id.' })
  defaultWalletId?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'categoryId must be a valid category id.' })
  categoryId?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;

  @IsOptional()
  @IsEnum(MonthlyPlanLiabilityMode, {
    message: 'liabilityMode must be EXISTING or CREATE.',
  })
  liabilityMode?: MonthlyPlanLiabilityMode;

  @IsOptional()
  @IsUUID(undefined, { message: 'liabilityId must be a valid liability id.' })
  liabilityId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'liabilityName cannot be empty.' })
  @MaxLength(100, { message: 'liabilityName is too long (max 100 characters).' })
  liabilityName?: string;

  @IsOptional()
  @IsEnum(LiabilityKind, { message: 'liabilityKind must be LOAN, CREDIT_CARD or OTHER.' })
  liabilityKind?: LiabilityKind;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, {
    message: 'liabilityKindOptionId must be a valid portfolio kind id.',
  })
  liabilityKindOptionId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'remainingInstallments must be an integer.' })
  @Min(1)
  @Max(1200)
  remainingInstallments?: number;

  @IsOptional()
  @Transform(moneyString)
  @IsMoney({ message: 'outstandingBalance must be a number with at most 2 decimal places.' })
  @Validate(PositiveMonthlyPlanMoneyConstraint)
  outstandingBalance?: string;
}

export class UpdateMonthlyPlanDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'title cannot be empty.' })
  @MaxLength(120, { message: 'title is too long (max 120 characters).' })
  title?: string;

  @IsOptional()
  @Transform(moneyString)
  @IsMoney({ message: 'amount must be a number with at most 2 decimal places.' })
  @Validate(PositiveMonthlyPlanMoneyConstraint)
  amount?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'dueDay must be an integer.' })
  @Min(1)
  @Max(31)
  dueDay?: number;

  @IsOptional()
  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  startMonth?: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  endMonth?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean.' })
  isActive?: boolean;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'defaultWalletId must be a valid wallet id.' })
  defaultWalletId?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'categoryId must be a valid category id.' })
  categoryId?: string | null;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class MonthlyPlanRecordDto {
  @IsEnum(MonthlyPlanRecordMode, {
    message: 'mode must be SCHEDULED, CUSTOM or FULL.',
  })
  mode!: MonthlyPlanRecordMode;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'walletId must be a valid wallet id.' })
  walletId?: string | null;

  @IsOptional()
  @Transform(moneyString)
  @IsMoney({ message: 'amount must be a number with at most 2 decimal places.' })
  amount?: string;

  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  scheduleMonth!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'occurredAt is required.' })
  occurredAt!: string;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string | null;
}

export class MonthlyPlanBatchRecordItemDto {
  @IsUUID(undefined, { message: 'planId must be a valid plan id.' })
  planId!: string;

  @IsUUID(undefined, { message: 'walletId must be a valid wallet id.' })
  walletId!: string;

  // Optimistic review token: the server recomputes this value under row locks immediately before
  // recording. A changed plan/payment is rejected instead of silently posting a different amount.
  @Transform(moneyString)
  @IsMoney({
    message: 'expectedRemainingAmount must be a number with at most 2 decimal places.',
  })
  @Validate(PositiveMonthlyPlanMoneyConstraint)
  expectedRemainingAmount!: string;
}

export class MonthlyPlanBatchRecordDto {
  @Transform(trim)
  @Validate(MonthlyPlanMonthConstraint)
  scheduleMonth!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'occurredAt is required.' })
  occurredAt!: string;

  @IsArray({ message: 'items must be an array.' })
  @ArrayMinSize(1, { message: 'Select at least one due monthly item.' })
  @ArrayMaxSize(50, { message: 'A batch can contain at most 50 monthly items.' })
  @ValidateNested({ each: true })
  @Type(() => MonthlyPlanBatchRecordItemDto)
  items!: MonthlyPlanBatchRecordItemDto[];
}

export class MonthlyPlanRecordParamsDto {
  @IsUUID(undefined, { message: 'id must be a valid UUID.' })
  id!: string;

  @IsUUID(undefined, { message: 'transactionId must be a valid UUID.' })
  transactionId!: string;
}
