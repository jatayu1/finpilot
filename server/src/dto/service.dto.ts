import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsMoney } from '../common/isMoney';
import { ServiceInterval, ServicePricingType } from '../entities/Service';

export class CreateServiceDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description!: string;

  @IsEnum(ServicePricingType)
  pricingType!: ServicePricingType;

  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney()
  amount!: string;

  @ValidateIf((dto: CreateServiceDto) => dto.pricingType === ServicePricingType.RECURRING)
  @IsEnum(ServiceInterval, { message: 'interval must be MONTHLY or QUARTERLY.' })
  interval?: ServiceInterval;
}

export class UpdateServiceDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsEnum(ServicePricingType)
  pricingType?: ServicePricingType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney()
  amount?: string;

  @ValidateIf((_dto, value) => value !== undefined && value !== null)
  @IsEnum(ServiceInterval, { message: 'interval must be MONTHLY or QUARTERLY.' })
  interval?: ServiceInterval | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
