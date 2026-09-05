import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { EngagementStatus } from '../entities/Engagement';

export class CreateEngagementDto {
  @IsUUID(undefined, { message: 'advisorId must be a valid advisor id.' })
  advisorId!: string;

  @IsUUID(undefined, { message: 'serviceId must be a valid service id.' })
  serviceId!: string;
}

export enum EngagementPerspective {
  ALL = 'ALL',
  CLIENT = 'CLIENT',
  PROVIDER = 'PROVIDER',
}

export class ListEngagementsQueryDto {
  @IsOptional()
  @IsEnum(EngagementStatus)
  status?: EngagementStatus;

  // Advisors keep member powers, so ALL is the safe default: it returns engagements where
  // the caller is either client or provider instead of silently hiding one perspective.
  @IsOptional()
  @IsEnum(EngagementPerspective)
  perspective?: EngagementPerspective = EngagementPerspective.ALL;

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

export class MemberIdDto {
  @IsUUID(undefined, { message: 'memberId must be a valid member id.' })
  memberId!: string;
}
