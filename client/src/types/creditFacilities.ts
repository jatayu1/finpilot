import type { Liability, MoneyAmount, UUID } from './domain';

export type CreditFacilityKind = 'CREDIT_CARD' | 'PAY_LATER' | 'CREDIT_LINE' | 'OTHER';
export type CreditFacilityStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';

export interface CreditFacility {
  id: UUID;
  name: string;
  provider: string | null;
  kind: CreditFacilityKind;
  creditLimit: MoneyAmount;
  status: CreditFacilityStatus;
  statementDay: number | null;
  paymentDueDay: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  usedCredit: MoneyAmount;
  availableCredit: MoneyAmount;
  overLimit: MoneyAmount;
  utilizationPercent: string;
  liabilities: Liability[];
}

export interface CreditFacilitiesSnapshot {
  summary: {
    currency: string;
    totalLimit: MoneyAmount;
    totalUsed: MoneyAmount;
    totalAvailable: MoneyAmount;
    totalOverLimit: MoneyAmount;
    facilityCount: number;
    activeCount: number;
  };
  facilities: CreditFacility[];
}

export interface CreateCreditUsageInput {
  name: string;
  amount: MoneyAmount;
  asOf: string;
  note?: string | null;
  monthlyPayment?: MoneyAmount;
  monthlyPaymentDueDay?: number;
  startMonth?: string;
  defaultWalletId?: UUID;
  categoryId?: UUID;
  allowOverLimit?: boolean;
}

export interface UpdateCreditFacilityInput {
  name: string;
  provider?: string | null;
  kind: CreditFacilityKind;
  creditLimit: MoneyAmount;
  status: CreditFacilityStatus;
  statementDay?: number | null;
  paymentDueDay?: number | null;
  note?: string | null;
}

export interface CreateCreditFacilityInput extends UpdateCreditFacilityInput {
  openingUsage?: CreateCreditUsageInput;
}

export interface CorrectCreditUsageInput {
  balance: MoneyAmount;
  asOf: string;
  note?: string | null;
  allowOverLimit?: boolean;
}
