import type { CollectionResult, PaginationQuery } from './api';

export type UUID = string;
export type ISODate = string;
export type ISODateTime = string;
export type MoneyAmount = string;

export type UserRole = 'MEMBER' | 'ADVISOR' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'SUSPENDED';

export interface UserSummary {
  id: UUID;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  baseCurrency?: string;
  avatarUrl?: string | null;
  hasAdvisorProfile?: boolean;
  createdAt?: ISODateTime;
  updatedAt?: ISODateTime;
}

export type WalletType = 'CASH' | 'BANK' | 'CARD' | 'DIGITAL';

export interface Wallet {
  id: UUID;
  userId?: UUID;
  name: string;
  type: WalletType;
  balance: MoneyAmount;
  currency: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateWalletInput {
  name: string;
  type: WalletType;
  currency: string;
}

export type UpdateWalletInput = Partial<CreateWalletInput>;

export interface AdjustWalletInput {
  targetBalance: MoneyAmount;
}

export type AssetKind = 'PROPERTY' | 'VEHICLE' | 'INVESTMENT' | 'OTHER';

export interface Asset {
  id: UUID;
  name: string;
  kind: AssetKind;
  value: MoneyAmount;
  asOf: ISODate;
  note: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateAssetInput {
  name: string;
  kind: AssetKind;
  value: MoneyAmount;
  asOf: ISODate;
  note?: string | null;
}

export type UpdateAssetInput = Partial<CreateAssetInput>;

export type LiabilityKind = 'LOAN' | 'CREDIT_CARD' | 'OTHER';

export interface Liability {
  id: UUID;
  name: string;
  kind: LiabilityKind;
  balance: MoneyAmount;
  monthlyPayment: MoneyAmount | null;
  monthlyPaymentDueDay: number | null;
  paidThisMonth: boolean;
  paidThisMonthAmount: MoneyAmount;
  asOf: ISODate;
  note: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateLiabilityInput {
  name: string;
  kind: LiabilityKind;
  balance: MoneyAmount;
  monthlyPayment?: MoneyAmount | null;
  monthlyPaymentDueDay?: number;
  asOf: ISODate;
  note?: string | null;
}

export type UpdateLiabilityInput = Partial<CreateLiabilityInput>;

export type LiabilityPaymentMode = 'MONTHLY' | 'CUSTOM' | 'FULL';

export interface CreateLiabilityPaymentInput {
  mode: LiabilityPaymentMode;
  walletId: UUID;
  occurredAt: ISODate;
  amount?: MoneyAmount;
  note?: string | null;
}

export interface LiabilityPaymentResult {
  liability: Liability;
  transaction: FinanceTransaction;
}

export interface LiabilityPaymentReversalResult {
  liability: Liability;
  transactionId: UUID;
  deleted: true;
}

export type MonthlyPlanType = 'INCOME' | 'EXPENSE';
export type MonthlyPlanKind = 'SALARY' | 'EMI' | 'SUBSCRIPTION' | 'BILL' | 'OTHER';
export type MonthlyPlanStatus =
  'UPCOMING' | 'DUE' | 'OVERDUE' | 'RECORDED' | 'PAUSED' | 'ENDED' | 'COMPLETED';

export interface MonthlyPlanMonthState {
  month: string;
  dueOn: ISODate;
  status: MonthlyPlanStatus;
  recordedAmount: MoneyAmount;
  remainingAmount: MoneyAmount;
  recordedThisMonth: boolean;
}

export interface MonthlyPlan {
  id: UUID;
  type: MonthlyPlanType;
  kind: MonthlyPlanKind;
  title: string;
  amount: MoneyAmount;
  dueDay: number;
  startMonth: string;
  endMonth: string | null;
  isActive: boolean;
  defaultWalletId: UUID | null;
  categoryId: UUID | null;
  liabilityId: UUID | null;
  note: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  defaultWallet?: Pick<Wallet, 'id' | 'name' | 'type' | 'currency'> | null;
  category?: {
    id: UUID;
    name: string;
    kind: CategoryKind;
    isSystem: boolean;
  } | null;
  liability?: Pick<Liability, 'id' | 'name' | 'kind' | 'balance'> | null;
  monthState: MonthlyPlanMonthState;
}

export interface MonthlyPlanSummary {
  expectedIncome: MoneyAmount;
  expectedExpense: MoneyAmount;
  expectedRemainder: MoneyAmount;
  activeCount: number;
  dueCount: number;
  recordedCount: number;
}

export interface MonthlyPlanSnapshot {
  month: string;
  currency: string;
  summary: MonthlyPlanSummary;
  plans: MonthlyPlan[];
}

export type MonthlyPlanLiabilityMode = 'EXISTING' | 'CREATE';

export interface CreateMonthlyPlanInput {
  type: MonthlyPlanType;
  kind: MonthlyPlanKind;
  title: string;
  amount: MoneyAmount;
  dueDay: number;
  startMonth: string;
  endMonth?: string | null;
  isActive?: boolean;
  defaultWalletId?: UUID | null;
  categoryId?: UUID | null;
  note?: string | null;
  liabilityMode?: MonthlyPlanLiabilityMode;
  liabilityId?: UUID;
  liabilityName?: string;
  liabilityKind?: LiabilityKind;
  remainingInstallments?: number;
  outstandingBalance?: MoneyAmount;
}

export type UpdateMonthlyPlanInput = Partial<
  Pick<
    CreateMonthlyPlanInput,
    | 'title'
    | 'amount'
    | 'dueDay'
    | 'startMonth'
    | 'endMonth'
    | 'isActive'
    | 'defaultWalletId'
    | 'categoryId'
    | 'note'
  >
>;

export type MonthlyPlanRecordMode = 'SCHEDULED' | 'CUSTOM' | 'FULL';

export interface CreateMonthlyPlanRecordInput {
  mode: MonthlyPlanRecordMode;
  walletId: UUID;
  scheduleMonth: string;
  occurredAt: ISODate;
  amount?: MoneyAmount;
  note?: string | null;
}

export interface MonthlyPlanRecordResult {
  plan: MonthlyPlan;
  transaction: FinanceTransaction;
}

export interface MonthlyPlanRecordReversalResult {
  plan: MonthlyPlan;
  transactionId: UUID;
  deleted: true;
}

export interface NetWorthSummary {
  currency: string;
  walletBalance: MoneyAmount;
  assetValue: MoneyAmount;
  liabilityBalance: MoneyAmount;
  netWorth: MoneyAmount;
  assetCount: number;
  liabilityCount: number;
  excludedWalletCount: number;
}

export interface PortfolioSnapshot {
  summary: NetWorthSummary;
  assets: Asset[];
  liabilities: Liability[];
}

export type CategoryKind = 'INCOME' | 'EXPENSE';

export interface Category {
  id: UUID;
  userId?: UUID | null;
  name: string;
  kind: CategoryKind;
  isSystem?: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateCategoryInput {
  name: string;
  kind: CategoryKind;
}

export interface UpdateCategoryInput {
  name: string;
}

export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ADJUSTMENT';
export type TransactionSort =
  | 'occurredAt:desc'
  | 'occurredAt:asc'
  | 'amount:desc'
  | 'amount:asc'
  | 'createdAt:desc'
  | 'createdAt:asc'
  | '-occurredAt'
  | 'occurredAt';

export type WalletSummary = Pick<Wallet, 'id' | 'name' | 'type' | 'currency'>;
export type CategorySummary = Pick<Category, 'id' | 'name' | 'kind' | 'isSystem'>;

export interface FinanceTransaction {
  id: UUID;
  userId?: UUID;
  walletId: UUID;
  toWalletId: UUID | null;
  categoryId: UUID | null;
  liabilityId: UUID | null;
  monthlyPlanId: UUID | null;
  scheduleMonth: string | null;
  type: TransactionType;
  amount: MoneyAmount;
  title: string;
  note: string | null;
  receiptUrl: string | null;
  occurredAt: ISODate;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  wallet?: WalletSummary;
  toWallet?: WalletSummary | null;
  category?: CategorySummary | null;
  liability?: Pick<Liability, 'id' | 'name'> | null;
  monthlyPlan?: Pick<MonthlyPlan, 'id' | 'title' | 'kind'> | null;
}

export interface CreateTransactionInput {
  type: TransactionType;
  amount: MoneyAmount;
  title: string;
  note?: string | null;
  walletId: UUID;
  toWalletId?: UUID | null;
  categoryId?: UUID | null;
  occurredAt: ISODate;
}

export type UpdateTransactionInput = Partial<CreateTransactionInput>;

export interface TransactionQuery extends PaginationQuery {
  q?: string;
  type?: TransactionType;
  categoryId?: UUID;
  walletId?: UUID;
  dateFrom?: ISODate;
  dateTo?: ISODate;
  sort?: TransactionSort;
}

export type BudgetStatus = 'OK' | 'NEAR' | 'OVER';

export interface Budget {
  id: UUID;
  userId?: UUID;
  categoryId: UUID | null;
  month: ISODate;
  amountLimit: MoneyAmount;
  spent: MoneyAmount;
  remaining: MoneyAmount;
  status: BudgetStatus;
  category: CategorySummary | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateBudgetInput {
  categoryId?: UUID | null;
  month: ISODate;
  amountLimit: MoneyAmount;
}

export interface UpdateBudgetInput {
  amountLimit: MoneyAmount;
}

export type GoalStatus = 'ACTIVE' | 'ACHIEVED' | 'ARCHIVED';

export interface Goal {
  id: UUID;
  userId?: UUID;
  name: string;
  targetAmount: MoneyAmount;
  savedAmount: MoneyAmount;
  targetDate: ISODate | null;
  status: GoalStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateGoalInput {
  name: string;
  targetAmount: MoneyAmount;
  targetDate?: ISODate | null;
}

export interface UpdateGoalInput {
  name?: string;
  targetAmount?: MoneyAmount;
  targetDate?: ISODate | null;
  status?: GoalStatus;
}

export interface ContributeGoalInput {
  amount: MoneyAmount;
}

export interface FinanceSummary {
  dateFrom: ISODate;
  dateTo: ISODate;
  income: MoneyAmount;
  expense: MoneyAmount;
  net: MoneyAmount;
}

export type AdvisorApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AdvisorApplication {
  id: UUID;
  userId: UUID;
  pitch: string;
  status: AdvisorApplicationStatus;
  reviewedByAdminId: UUID | null;
  decidedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  user?: UserSummary;
  applicant?: UserSummary;
  reviewedByAdmin?: UserSummary | null;
}

export interface CreateAdvisorApplicationInput {
  pitch: string;
}

export interface DecideAdvisorApplicationInput {
  status: Exclude<AdvisorApplicationStatus, 'PENDING'>;
}

export interface AdvisorProfile {
  id: UUID;
  userId: UUID;
  fullName: string;
  avatarUrl: string | null;
  coverImageUrl: string | null;
  headline: string;
  bio: string;
  expertiseTags: string[];
  isOpenForWork: boolean;
  ratingAvg: MoneyAmount;
  ratingCount: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface UpdateAdvisorProfileInput {
  headline: string;
  bio: string;
  expertiseTags: string[];
}

export type PricingType = 'ONE_TIME' | 'RECURRING';
export type ServiceInterval = 'MONTHLY' | 'QUARTERLY';

export interface AdvisorService {
  id: UUID;
  advisorId: UUID;
  title: string;
  description: string;
  pricingType: PricingType;
  amount: MoneyAmount;
  interval: ServiceInterval | null;
  isActive: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateAdvisorServiceInput {
  title: string;
  description: string;
  pricingType: PricingType;
  amount: MoneyAmount;
  interval?: ServiceInterval | null;
}

export type UpdateAdvisorServiceInput = Partial<CreateAdvisorServiceInput> & {
  isActive?: boolean;
};

export interface AdvisorDiscoveryQuery extends PaginationQuery {
  q?: string;
  expertise?: string;
  openForWork?: boolean;
  minRating?: number;
  sort?: 'rating:desc' | 'rating:asc' | 'newest';
}

export interface PublicAdvisorProfile extends AdvisorProfile {
  services: AdvisorService[];
  reviews: Review[];
}

export type EngagementStatus = 'REQUESTED' | 'ACTIVE' | 'ENDED' | 'REJECTED';

export interface PublicPersonSummary {
  id: UUID;
  fullName: string;
  avatarUrl: string | null;
}

export interface Engagement {
  id: UUID;
  memberId: UUID;
  advisorId: UUID;
  serviceId: UUID;
  status: EngagementStatus;
  startedAt: ISODateTime | null;
  endedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  perspective: 'CLIENT' | 'PROVIDER';
  hasReview: boolean;
  member?: PublicPersonSummary;
  advisor?: PublicPersonSummary;
  service?: AdvisorService;
  payment?: Pick<Payment, 'id' | 'amount' | 'status' | 'type'> | null;
}

export interface CreateEngagementInput {
  advisorId: UUID;
  serviceId: UUID;
}

export interface EngagementQuery extends PaginationQuery {
  status?: EngagementStatus;
  perspective?: 'ALL' | 'CLIENT' | 'PROVIDER';
}

export type PaymentStatus = 'SIMULATED_PAID' | 'SCHEDULED' | 'REFUNDED_SIM' | 'FAILED_SIM';

export interface Payment {
  id: UUID;
  engagementId: UUID;
  memberId: UUID;
  advisorId: UUID;
  amount: MoneyAmount;
  type: PricingType;
  status: PaymentStatus;
  paidAt: ISODateTime | null;
  createdAt: ISODateTime;
  perspective: 'PAID' | 'RECEIVED' | 'BOTH';
}

export interface AdvisorClient {
  engagementId: UUID;
  member: PublicPersonSummary & { baseCurrency: string };
  service: Pick<AdvisorService, 'id' | 'title' | 'pricingType'>;
  startedAt: ISODateTime | null;
}

export type RecommendationTopic = 'SPENDING' | 'SAVING' | 'BUDGET' | 'GOAL' | 'DEBT' | 'OTHER';
export type RecommendationStatus = 'OPEN' | 'COMPLETED' | 'DISMISSED';

export interface Recommendation {
  id: UUID;
  engagementId: UUID;
  advisorId: UUID;
  memberId: UUID;
  title: string;
  body: string;
  topic: RecommendationTopic;
  status: RecommendationStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  direction?: 'RECEIVED' | 'SENT';
  engagement?: Engagement;
}

export interface CreateRecommendationInput {
  engagementId: UUID;
  title: string;
  body: string;
  topic: RecommendationTopic;
}

export interface RecommendationQuery {
  engagementId?: UUID;
  status?: RecommendationStatus;
  direction?: 'ALL' | 'RECEIVED' | 'SENT';
}

export interface UpdateRecommendationStatusInput {
  status: Exclude<RecommendationStatus, 'OPEN'>;
}

export interface Review {
  id: UUID;
  engagementId: UUID;
  memberId: UUID;
  advisorId: UUID;
  rating: number;
  comment: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  member?: PublicPersonSummary;
}

export interface CreateReviewInput {
  engagementId: UUID;
  rating: number;
  comment?: string | null;
}

export type UserReportReason = 'SPAM' | 'ABUSE' | 'FRAUD' | 'INAPPROPRIATE' | 'OTHER';
export type UserReportStatus = 'OPEN' | 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED';

export interface ReportUserSummary extends PublicPersonSummary {
  email?: string;
  role: UserRole;
  status: UserStatus;
}

export interface UserReport {
  id: UUID;
  reporterId: UUID;
  reportedUserId: UUID;
  reason: UserReportReason;
  description: string;
  status: UserReportStatus;
  handledByAdminId: UUID | null;
  adminNote?: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  reporter?: ReportUserSummary;
  reportedUser?: ReportUserSummary;
  handledByAdmin?: ReportUserSummary | null;
}

export interface CreateUserReportInput {
  reportedUserId: UUID;
  reason: UserReportReason;
  description: string;
}

export interface ResolveUserReportInput {
  status: Exclude<UserReportStatus, 'OPEN'>;
  adminNote?: string;
  suspendUser?: boolean;
}

export interface UserListQuery extends PaginationQuery {
  q?: string;
  role?: UserRole;
  status?: UserStatus;
  sort?: 'createdAt:desc' | 'createdAt:asc' | 'fullName:asc' | 'fullName:desc';
}

export interface AdminInsights {
  usersByRole: Partial<Record<UserRole, number>>;
  activeEngagements: number;
  simulatedGmv: MoneyAmount;
  openReports: number;
  ratingDistribution: Record<string, number> | Array<{ rating: number; count: number }>;
}

export interface UpdateProfileInput {
  fullName?: string;
  baseCurrency?: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface DashboardData {
  summary: FinanceSummary;
  budgets: CollectionResult<Budget>;
  goals: CollectionResult<Goal>;
  recentTransactions: CollectionResult<FinanceTransaction>;
  portfolioSummary: NetWorthSummary;
}
