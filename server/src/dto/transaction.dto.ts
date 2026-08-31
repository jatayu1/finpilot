import {
  IsEnum,
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
  isUUID,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { TransactionType } from '../entities/Transaction';
import { IsMoney } from '../common/isMoney';
import { isPositive } from '../utils/money';

// ---- cross-field rules (a custom constraint can read the whole DTO via args.object) ----

// rule #8: amount must be > 0 for every type EXCEPT ADJUSTMENT (which is a signed delta).
@ValidatorConstraint({ name: 'amountSign', async: false })
class AmountSignConstraint implements ValidatorConstraintInterface {
  validate(amount: unknown, args: ValidationArguments): boolean {
    const { type } = args.object as CreateTransactionDto;
    if (type === TransactionType.ADJUSTMENT) return true; // signed adjustment: validity via @IsMoney
    try {
      return isPositive(String(amount)); // every other type must be strictly positive
    } catch {
      return false;
    }
  }
  defaultMessage(): string {
    return 'amount must be greater than 0 (except for an ADJUSTMENT, which may be signed).';
  }
}

// rule #7: toWalletId is required AND different from walletId ONLY for a TRANSFER; absent otherwise.
@ValidatorConstraint({ name: 'transferWallet', async: false })
class TransferWalletConstraint implements ValidatorConstraintInterface {
  validate(toWalletId: unknown, args: ValidationArguments): boolean {
    const dto = args.object as CreateTransactionDto;
    if (dto.type === TransactionType.TRANSFER) {
      return typeof toWalletId === 'string' && isUUID(toWalletId) && toWalletId !== dto.walletId;
    }
    return toWalletId === undefined || toWalletId === null; // non-transfer: no destination wallet
  }
  defaultMessage(args: ValidationArguments): string {
    const dto = args.object as CreateTransactionDto;
    return dto.type === TransactionType.TRANSFER
      ? 'A TRANSFER needs toWalletId to be a different wallet from walletId.'
      : 'toWalletId is only allowed when type is TRANSFER.';
  }
}

// occurredAt: a real calendar date (YYYY-MM-DD), not in the future.
@ValidatorConstraint({ name: 'notFutureDate', async: false })
class NotFutureDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    // reject impossible dates (e.g. 2026-02-30 rolls over) by round-tripping.
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
    return value <= new Date().toISOString().slice(0, 10); // lexicographic YYYY-MM-DD = chronological
  }
  defaultMessage(): string {
    return 'occurredAt must be a valid date (YYYY-MM-DD) that is not in the future.';
  }
}

// ---- the DTO ----
// NOTE: no `userId` here — the server sets ownership from req.user (whitelist drops any it's sent).
export class CreateTransactionDto {
  @IsEnum(TransactionType, { message: 'type must be INCOME, EXPENSE, TRANSFER or ADJUSTMENT.' })
  type!: TransactionType;

  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'amount must be a number with at most 2 decimal places.' })
  @Validate(AmountSignConstraint)
  amount!: string;

  @IsString()
  @IsNotEmpty({ message: 'title is required.' })
  @MaxLength(120, { message: 'title is too long (max 120 characters).' })
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'note is too long (max 1000 characters).' })
  note?: string;

  @IsUUID(undefined, { message: 'walletId must be a valid wallet id.' })
  walletId!: string;

  // Validated entirely by TransferWalletConstraint (presence + uuid + difference depend on type),
  // so no @IsOptional/@IsUUID here — the constraint must run even when it's absent.
  @Validate(TransferWalletConstraint)
  toWalletId?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'categoryId must be a valid category id.' })
  categoryId?: string;

  @Validate(NotFutureDateConstraint)
  occurredAt!: string;
}
