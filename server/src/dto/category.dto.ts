import { IsString, IsNotEmpty, IsEnum, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { CategoryKind } from '../entities/Category';

// Create a custom category. NOTE: there is no `userId` here (the server sets it from req.user)
// and no `isSystem` (it's derived from userId === null). The validate middleware's whitelist
// drops any such fields a client tries to send — this is the mass-assignment guard.
export class CreateCategoryDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Category name is required.' })
  @MaxLength(60, { message: 'Category name is too long (max 60 characters).' })
  name!: string;

  @IsEnum(CategoryKind, { message: 'kind must be INCOME or EXPENSE.' })
  kind!: CategoryKind;
}

// Update a custom category — only the name is editable (kind is fixed once created, since
// existing transactions are already tagged with it).
export class UpdateCategoryDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Category name is required.' })
  @MaxLength(60, { message: 'Category name is too long (max 60 characters).' })
  name!: string;
}
