import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

function normalizeTags(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return [...new Set(value.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))];
}

export class UpdateProfileDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160)
  headline!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(4000)
  bio!: string;

  @Transform(({ value }) => normalizeTags(value))
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  expertiseTags!: string[];
}

export class AvailabilityDto {
  @IsBoolean()
  isOpenForWork!: boolean;
}

export enum AdvisorSort {
  RATING_DESC = 'rating:desc',
  RATING_ASC = 'rating:asc',
  NEWEST = 'newest',
}

export class DiscoverQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @MaxLength(40)
  expertise?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean()
  openForWork?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(5)
  minRating?: number;

  @IsOptional()
  @IsEnum(AdvisorSort)
  sort?: AdvisorSort = AdvisorSort.RATING_DESC;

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

export class AdvisorIdDto {
  @IsUUID(undefined, { message: 'id must be a valid advisor id.' })
  id!: string;
}
