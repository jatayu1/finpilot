import { IsString, IsNotEmpty, IsEnum, IsOptional, MaxLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import { WalletType } from '../entities/Wallet';

// Trim + uppercase a currency code so 'inr' and ' INR ' both become 'INR'.
const normalizeCurrency = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

// Create a wallet. `balance` is NOT here — it starts at 0 and is system-maintained (rule #4).
export class CreateWalletDto {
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
