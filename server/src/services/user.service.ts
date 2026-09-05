import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/data-source';
import { ValidationError, NotFoundError } from '../common/AppError';
import { env } from '../config/env';
import { ChangePasswordDto, UpdateMeDto } from '../dto/user.dto';
import { User, UserRole, UserStatus } from '../entities/User';

export interface PublicUserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  baseCurrency: string;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function toPublicProfile(user: User): PublicUserProfile {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: user.status,
    baseCurrency: user.baseCurrency,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function updateMe(userId: string, dto: UpdateMeDto): Promise<PublicUserProfile> {
  const repository = AppDataSource.getRepository(User);
  const patch: Partial<Pick<User, 'fullName' | 'avatarUrl' | 'baseCurrency'>> = {};

  if (dto.fullName !== undefined) {
    const fullName = dto.fullName.trim();
    if (!fullName) throw new ValidationError('fullName cannot be empty.');
    patch.fullName = fullName;
  }
  if (Object.prototype.hasOwnProperty.call(dto, 'avatarUrl')) {
    const avatarUrl = dto.avatarUrl?.trim() || null;
    if (avatarUrl && !/^(https?:\/\/|\/uploads\/)/i.test(avatarUrl)) {
      throw new ValidationError('avatarUrl must be an HTTP(S) URL or a local /uploads/ URL.');
    }
    patch.avatarUrl = avatarUrl;
  }
  if (dto.baseCurrency !== undefined) {
    const currency = dto.baseCurrency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new ValidationError('baseCurrency must be a 3-letter ISO code.');
    }
    patch.baseCurrency = currency;
  }

  // A member-editable profile patch must never save stale role/status/passwordHash columns over a
  // concurrent approval, suspension, or password change. Restrict the SQL UPDATE to this DTO.
  if (Object.keys(patch).length > 0) {
    const result = await repository.update({ id: userId }, patch);
    if (result.affected === 0) throw new NotFoundError('User not found.');
  }
  const user = await repository.findOne({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found.');
  return toPublicProfile(user);
}

export async function changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
  if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(dto.newPassword) || dto.newPassword.length < 8) {
    throw new ValidationError(
      'New password must be at least 8 characters and include upper, lower, and digit.',
    );
  }
  if (dto.currentPassword === dto.newPassword) {
    throw new ValidationError('New password must be different from the current password.');
  }

  await AppDataSource.transaction(async (manager) => {
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundError('User not found.');
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new ValidationError('Current password is incorrect.');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, env.bcryptRounds);
    await manager.save(User, user);
  });
}
