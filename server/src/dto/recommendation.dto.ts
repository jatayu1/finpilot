import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { RecommendationStatus, RecommendationTopic } from '../entities/Recommendation';

export class CreateRecommendationDto {
  @IsUUID(undefined, { message: 'engagementId must be a valid engagement id.' })
  engagementId!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  body!: string;

  @IsEnum(RecommendationTopic)
  topic!: RecommendationTopic;
}

export class UpdateRecommendationStatusDto {
  @IsIn([RecommendationStatus.COMPLETED, RecommendationStatus.DISMISSED], {
    message: 'status must be COMPLETED or DISMISSED.',
  })
  status!: RecommendationStatus.COMPLETED | RecommendationStatus.DISMISSED;
}

export enum RecommendationDirection {
  ALL = 'ALL',
  RECEIVED = 'RECEIVED',
  SENT = 'SENT',
}

export class ListRecommendationsQueryDto {
  @IsOptional()
  @IsUUID()
  engagementId?: string;

  @IsOptional()
  @IsEnum(RecommendationStatus)
  status?: RecommendationStatus;

  // An advisor may also hire another advisor. ALL preserves both member and provider views.
  @IsOptional()
  @IsEnum(RecommendationDirection)
  direction?: RecommendationDirection = RecommendationDirection.ALL;
}
