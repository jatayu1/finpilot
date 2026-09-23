import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/data-source';
import { CreditFacility } from '../entities/CreditFacility';
import { ValidationError, NotFoundError } from '../common/AppError';
import { env } from '../config/env';
import { ChangePasswordDto, UpdateMeDto, UpdatePreferencesDto } from '../dto/user.dto';
import { Asset } from '../entities/Asset';
import { Liability } from '../entities/Liability';
import { MonthlyPlan } from '../entities/MonthlyPlan';
import { NumberGrouping, ThemePreference, User, UserRole, UserStatus } from '../entities/User';
import { localStorageService } from './localStorage.service';

const AVATARS_NAMESPACE = 'avatars';

export interface PublicUserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  baseCurrency: string;
  numberGrouping: NumberGrouping;
  themePreference: ThemePreference;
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
    numberGrouping: user.numberGrouping,
    themePreference: user.themePreference,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function updateMe(userId: string, dto: UpdateMeDto): Promise<PublicUserProfile> {
  if (Object.prototype.hasOwnProperty.call(dto, 'avatarUrl')) {
    throw new ValidationError(
      'avatarUrl cannot be changed here; use the avatar upload or delete endpoint.',
    );
  }

  const patch: Partial<Pick<User, 'fullName' | 'baseCurrency'>> = {};

  if (dto.fullName !== undefined) {
    if (typeof dto.fullName !== 'string') {
      throw new ValidationError('fullName must be a string.');
    }
    const fullName = dto.fullName.trim();
    if (!fullName) throw new ValidationError('fullName cannot be empty.');
    patch.fullName = fullName;
  }
  if (dto.baseCurrency !== undefined) {
    if (typeof dto.baseCurrency !== 'string') {
      throw new ValidationError('baseCurrency must be a 3-letter ISO code.');
    }
    const currency = dto.baseCurrency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new ValidationError('baseCurrency must be a 3-letter ISO code.');
    }
    patch.baseCurrency = currency;
  }

  return AppDataSource.transaction(async (manager) => {
    // The lock makes the portfolio-existence check and currency update one atomic decision.
    // Portfolio inserts also need a key-share lock on this referenced user row, so they cannot
    // race a currency change and leave an existing implicit-currency value reinterpreted.
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundError('User not found.');

    if (
      patch.baseCurrency !== undefined &&
      patch.baseCurrency !== user.baseCurrency.trim().toUpperCase()
    ) {
      const hasAssets = await manager.getRepository(Asset).exists({ where: { userId } });
      const hasLiabilities = await manager.getRepository(Liability).exists({ where: { userId } });
      const hasMonthlyPlans = await manager
        .getRepository(MonthlyPlan)
        .exists({ where: { userId } });
      const hasCreditFacilities = await manager
        .getRepository(CreditFacility)
        .exists({ where: { userId } });
      if (hasAssets || hasLiabilities) {
        throw new ValidationError(
          'baseCurrency cannot be changed while portfolio assets or liabilities exist. Delete those records before changing currency.',
        );
      }
      if (hasMonthlyPlans) {
        throw new ValidationError(
          'baseCurrency cannot be changed while monthly plans exist. Delete those records before changing currency.',
        );
      }
      if (hasCreditFacilities) {
        throw new ValidationError(
          'baseCurrency cannot be changed while credit facilities exist. Remove those records before changing currency.',
        );
      }
    }

    if (Object.keys(patch).length > 0) {
      // A column-scoped update cannot overwrite role/status/password/avatar changes made concurrently.
      await manager.update(User, { id: userId }, patch);
    }
    const updatedUser = await manager.findOne(User, { where: { id: userId } });
    if (!updatedUser) throw new NotFoundError('User not found.');
    return toPublicProfile(updatedUser);
  });
}

export async function updatePreferences(
  userId: string,
  dto: UpdatePreferencesDto,
): Promise<PublicUserProfile> {
  const patch: Partial<Pick<User, 'numberGrouping' | 'themePreference'>> = {};
  if (dto.numberGrouping !== undefined) patch.numberGrouping = dto.numberGrouping;
  if (dto.themePreference !== undefined) patch.themePreference = dto.themePreference;

  if (Object.keys(patch).length === 0) {
    throw new ValidationError('Provide numberGrouping, themePreference, or both.');
  }
  await AppDataSource.getRepository(User).update({ id: userId }, patch);

  const user = await AppDataSource.getRepository(User).findOne({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found.');
  return toPublicProfile(user);
}

/** Attach a newly-uploaded local image, or pass null to remove the current avatar. */
export async function replaceAvatar(
  userId: string,
  avatarUrl: string | null,
): Promise<PublicUserProfile> {
  if (avatarUrl && !localStorageService.isPublicUrlInNamespace(avatarUrl, AVATARS_NAMESPACE)) {
    throw new ValidationError('Invalid local avatar URL.');
  }

  const result = await AppDataSource.transaction(async (manager) => {
    const user = await manager.findOne(User, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!user) throw new NotFoundError('User not found.');
    const previousAvatarUrl = user.avatarUrl;
    await manager.update(User, { id: userId }, { avatarUrl });
    const updatedUser = await manager.findOne(User, { where: { id: userId } });
    if (!updatedUser) throw new NotFoundError('User not found.');
    return { previousAvatarUrl, profile: toPublicProfile(updatedUser) };
  });

  if (result.previousAvatarUrl !== avatarUrl) {
    await cleanStoredAvatar(
      result.previousAvatarUrl,
      avatarUrl ? 'replaced avatar' : 'removed avatar',
    );
  }
  return result.profile;
}

async function cleanStoredAvatar(fileUrl: string | null, context: string): Promise<void> {
  if (!fileUrl || !localStorageService.isPublicUrlInNamespace(fileUrl, AVATARS_NAMESPACE)) return;
  try {
    await localStorageService.removePublicUrl(fileUrl);
  } catch (error) {
    // The database update already committed; do not invite a retry that could replace newer data.
    console.error(`Failed to clean up ${context}:`, error);
  }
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
