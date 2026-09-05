import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AdvisorApplicationStatus } from '../entities/AdvisorApplication';

export class CreateApplicationDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'pitch is required.' })
  @MinLength(20, { message: 'pitch must be at least 20 characters.' })
  @MaxLength(2000, { message: 'pitch is too long (max 2000 characters).' })
  pitch!: string;
}

export class DecideApplicationDto {
  @IsIn([AdvisorApplicationStatus.APPROVED, AdvisorApplicationStatus.REJECTED], {
    message: 'status must be APPROVED or REJECTED.',
  })
  status!: AdvisorApplicationStatus.APPROVED | AdvisorApplicationStatus.REJECTED;
}

export class ListApplicationsQueryDto {
  @IsOptional()
  @IsEnum(AdvisorApplicationStatus)
  status?: AdvisorApplicationStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
