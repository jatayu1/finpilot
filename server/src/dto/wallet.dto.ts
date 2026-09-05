import { IsString, IsNotEmpty, IsEnum, IsOptional, MaxLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { WalletType } from '../entities/Wallet';
import { IsMoney } from '../common/isMoney';

// Trim + uppercase a currency code so 'inr' and ' INR ' both become 'INR'.
const normalizeCurrency = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

// Create a wallet. `balance` is NOT here — it starts at 0 and is system-maintained (rule #4).
export class CreateWalletDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Wallet name is required.' })
  @MaxLength(60, { message: 'Wallet name is too long (max 60 characters).' })
  name!: string;

  @IsEnum(WalletType, { message: 'type must be CASH, BANK, CARD or DIGITAL.' })
  type!: WalletType;

  @Transform(normalizeCurrency)
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter ISO code (e.g. INR, USD).' })
  currency!: string;
}

// Update a wallet — a partial patch of name/type/currency only.
// ⚠️ There is NO `balance` field (rule #4 / BR-2): the balance is system-maintained, so it can
// never be set through this endpoint. Even if a client sends `balance`, the whitelist drops it.
export class UpdateWalletDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Wallet name cannot be empty.' })
  @MaxLength(60, { message: 'Wallet name is too long (max 60 characters).' })
  name?: string;

  @IsOptional()
  @IsEnum(WalletType, { message: 'type must be CASH, BANK, CARD or DIGITAL.' })
  type?: WalletType;

  @IsOptional()
  @Transform(normalizeCurrency)
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter ISO code (e.g. INR, USD).' })
  currency?: string;
}

// Reconcile a wallet to a target balance. The server computes the signed delta (target − current)
// and posts an ADJUSTMENT — so this is NOT a transaction amount, and it MAY be negative (e.g.
// reconciling to an overdrawn balance).
export class AdjustWalletDto {
  @Transform(({ value }) => (typeof value === 'number' ? value.toString() : value))
  @IsMoney({ message: 'targetBalance must be a number with at most 2 decimal places.' })
  targetBalance!: string;
}
