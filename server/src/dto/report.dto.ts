import {
  IsBoolean,
  IsEnum,
  IsIn,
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
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ReportReason, ReportStatus } from '../entities/Report';

@ValidatorConstraint({ name: 'summaryDate', async: false })
class SummaryDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid date in YYYY-MM-DD format.`;
  }
}

export class SummaryQueryDto {
  @Validate(SummaryDateConstraint)
  dateFrom!: string;

  @Validate(SummaryDateConstraint)
  dateTo!: string;
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateReportDto {
  @IsUUID(undefined, { message: 'reportedUserId must be a valid user id.' })
  reportedUserId!: string;

  @IsEnum(ReportReason, { message: 'reason is not supported.' })
  reason!: ReportReason;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'description is required.' })
  @MaxLength(2000, { message: 'description is too long (max 2000 characters).' })
  description!: string;
}

export class ResolveReportDto {
  @IsIn([ReportStatus.INVESTIGATING, ReportStatus.RESOLVED, ReportStatus.DISMISSED], {
    message: 'status must be INVESTIGATING, RESOLVED, or DISMISSED.',
  })
  status!: ReportStatus.INVESTIGATING | ReportStatus.RESOLVED | ReportStatus.DISMISSED;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(2000, { message: 'adminNote is too long (max 2000 characters).' })
  adminNote?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'suspendUser must be a boolean.' })
  suspendUser?: boolean = false;
}

export class ReportListQueryDto {
  @IsOptional()
  @IsEnum(ReportStatus, { message: 'status is not supported.' })
  status?: ReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer.' })
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'pageSize must be an integer.' })
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
