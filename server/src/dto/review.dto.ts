import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateReviewDto {
  @IsUUID(undefined, { message: 'engagementId must be a valid engagement id.' })
  engagementId!: string;

  @Type(() => Number)
  @IsInt({ message: 'rating must be an integer.' })
  @Min(1, { message: 'rating must be between 1 and 5.' })
  @Max(5, { message: 'rating must be between 1 and 5.' })
  rating!: number;

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(2000, { message: 'comment is too long (max 2000 characters).' })
  comment?: string | null;
}

export class AdvisorReviewParamsDto {
  @IsUUID(undefined, { message: 'advisorId must be a valid advisor id.' })
  advisorId!: string;
}

export class ReviewListQueryDto {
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
