import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CategoryKind } from '../entities/Category';
import { UserRole, UserStatus } from '../entities/User';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListUsersQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsIn(['createdAt:desc', 'createdAt:asc', 'fullName:asc', 'fullName:desc'])
  sort?: string = 'createdAt:desc';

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

export class UpdateUserStatusDto {
  @IsEnum(UserStatus, { message: 'status must be ACTIVE or SUSPENDED.' })
  status!: UserStatus;
}

export class CreateSystemCategoryDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Category name is required.' })
  @MaxLength(60, { message: 'Category name is too long (max 60 characters).' })
  name!: string;

  @IsEnum(CategoryKind, { message: 'kind must be INCOME or EXPENSE.' })
  kind!: CategoryKind;
}

export class UpdateSystemCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Category name cannot be empty.' })
  @MaxLength(60, { message: 'Category name is too long (max 60 characters).' })
  name?: string;

  @IsOptional()
  @IsEnum(CategoryKind, { message: 'kind must be INCOME or EXPENSE.' })
  kind?: CategoryKind;
}

export class SystemCategoryListQueryDto {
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
  pageSize?: number = 50;
}
