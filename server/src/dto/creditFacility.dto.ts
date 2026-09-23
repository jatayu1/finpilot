import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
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
import { CreditFacilityKind, CreditFacilityStatus } from '../entities/CreditFacility';
import { isPositive, toStored } from '../utils/money';
import { isValidPlanMonth } from './monthlyPlan.dto';
import { isValidPortfolioAsOfDate } from './portfolio.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const moneyString = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? value.toString() : value;
const dayNumber = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

@ValidatorConstraint({ name: 'creditMoney', async: false })
class CreditMoneyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    try {
      const stored = toStored(value as string | number);
      return args.constraints?.[0] === 'nonNegative' ? !stored.startsWith('-') : isPositive(stored);
    } catch {
      return false;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be ${args.constraints?.[0] === 'nonNegative' ? 'non-negative' : 'greater than 0'} and fit numeric(14,2).`;
  }
}

@ValidatorConstraint({ name: 'creditAsOf', async: false })
class CreditAsOfConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidPortfolioAsOfDate(value);
  }

  defaultMessage(): string {
    return 'asOf must be a valid YYYY-MM-DD date that is not in the future.';
  }
}

@ValidatorConstraint({ name: 'creditStartMonth', async: false })
class CreditStartMonthConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidPlanMonth(value);
  }

  defaultMessage(): string {
    return 'startMonth must be a valid month in YYYY-MM format.';
  }
}

export class CreditUsageDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @Transform(moneyString)
  @IsMoney()
  @Validate(CreditMoneyConstraint)
  amount!: string;

  @Transform(trim)
  @Validate(CreditAsOfConstraint)
  asOf!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @IsOptional()
  @Transform(moneyString)
  @IsMoney()
  @Validate(CreditMoneyConstraint)
  monthlyPayment?: string | null;

  @IsOptional()
  @Transform(dayNumber)
  @IsInt()
  @Min(1)
  @Max(31)
  monthlyPaymentDueDay?: number | null;

  @IsOptional()
  @Transform(trim)
  @Validate(CreditStartMonthConstraint)
  startMonth?: string | null;

  @IsOptional()
  @IsUUID()
  defaultWalletId?: string | null;

  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  allowOverLimit?: boolean;
}

export class CreateCreditFacilityDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  provider?: string | null;

  @IsEnum(CreditFacilityKind)
  kind!: CreditFacilityKind;

  @Transform(moneyString)
  @IsMoney()
  @Validate(CreditMoneyConstraint)
  creditLimit!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CreditFacilityStatus)
  status?: CreditFacilityStatus;

  @IsOptional()
  @Transform(dayNumber)
  @IsInt()
  @Min(1)
  @Max(31)
  statementDay?: number | null;

  @IsOptional()
  @Transform(dayNumber)
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDueDay?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => CreditUsageDto)
  openingUsage?: CreditUsageDto;
}

export class UpdateCreditFacilityDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  provider?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CreditFacilityKind)
  kind?: CreditFacilityKind;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(moneyString)
  @IsMoney()
  @Validate(CreditMoneyConstraint)
  creditLimit?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CreditFacilityStatus)
  status?: CreditFacilityStatus;

  @IsOptional()
  @Transform(dayNumber)
  @IsInt()
  @Min(1)
  @Max(31)
  statementDay?: number | null;

  @IsOptional()
  @Transform(dayNumber)
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDueDay?: number | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class LinkCreditLiabilityDto {
  @IsUUID()
  liabilityId!: string;
}

export class CreditLiabilityParamsDto {
  @IsUUID()
  id!: string;

  @IsUUID()
  liabilityId!: string;
}

export class CorrectCreditLiabilityDto {
  @Transform(moneyString)
  @IsMoney()
  @Validate(CreditMoneyConstraint, ['nonNegative'])
  balance!: string;

  @Transform(trim)
  @Validate(CreditAsOfConstraint)
  asOf!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  allowOverLimit?: boolean;
}
