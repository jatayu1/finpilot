import 'reflect-metadata';
import bcrypt from 'bcrypt';
import { In, IsNull } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { env } from '../config/env';
import { portfolioToday } from '../dto/portfolio.dto';
import { AdvisorApplication, AdvisorApplicationStatus } from '../entities/AdvisorApplication';
import { AdvisorProfile } from '../entities/AdvisorProfile';
import { Asset, AssetKind } from '../entities/Asset';
import { Budget } from '../entities/Budget';
import { Category, CategoryKind } from '../entities/Category';
import { Engagement, EngagementStatus } from '../entities/Engagement';
import { Goal, GoalStatus } from '../entities/Goal';
import { Liability, LiabilityKind } from '../entities/Liability';
import { MonthlyPlan, MonthlyPlanKind, MonthlyPlanType } from '../entities/MonthlyPlan';
import { Payment, PaymentStatus, PaymentType } from '../entities/Payment';
import {
  Recommendation,
  RecommendationStatus,
  RecommendationTopic,
} from '../entities/Recommendation';
import { Review } from '../entities/Review';
import { Service, ServicePricingType } from '../entities/Service';
import { Transaction, TransactionType } from '../entities/Transaction';
import { User, UserRole, UserStatus } from '../entities/User';
import { Wallet, WalletType } from '../entities/Wallet';
import * as goalService from '../services/goal.service';
import * as monthlyPlanService from '../services/monthlyPlan.service';
import * as portfolioService from '../services/portfolio.service';
import * as transactionService from '../services/transaction.service';
import * as walletService from '../services/wallet.service';

// Deterministic local-demo accounts. These are intentionally code constants for the college demo,
// never production defaults. The Admin account continues to use ADMIN_* from .env.
export const DEMO_CREDENTIALS = {
  member: {
    email: 'member@finpilot.local',
    password: 'Member@12345',
    fullName: 'Maya Member',
  },
  advisor: {
    email: 'advisor@finpilot.local',
    password: 'Advisor@12345',
    fullName: 'Arjun Advisor',
  },
} as const;

interface UserSeed {
  email: string;
  password: string;
  fullName: string;
  role: UserRole;
}

async function ensureUser(seed: UserSeed): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  const email = seed.email.trim().toLowerCase();
  let user = await repository.findOne({ where: { email } });

  if (!user) {
    user = repository.create({
      email,
      passwordHash: await bcrypt.hash(seed.password, env.bcryptRounds),
      fullName: seed.fullName,
      role: seed.role,
      status: UserStatus.ACTIVE,
      baseCurrency: 'INR',
      avatarUrl: null,
    });
    return repository.save(user);
  }

  // These email addresses belong to the deterministic demo fixture. Repair their login/role if a
  // previous partial seed left them incomplete, but preserve unrelated accounts and all user data.
  user.fullName = seed.fullName;
  user.role = seed.role;
  user.status = UserStatus.ACTIVE;
  user.baseCurrency = 'INR';
  if (!(await bcrypt.compare(seed.password, user.passwordHash))) {
    user.passwordHash = await bcrypt.hash(seed.password, env.bcryptRounds);
  }
  return repository.save(user);
}

async function ensureSystemCategory(name: string, kind: CategoryKind): Promise<Category> {
  const repository = AppDataSource.getRepository(Category);
  const existing = await repository.findOne({
    where: { userId: IsNull(), name, kind },
  });
  if (existing) return existing;
  return repository.save(repository.create({ userId: null, name, kind }));
}

async function ensureWallet(userId: string, name: string, type: WalletType): Promise<Wallet> {
  const repository = AppDataSource.getRepository(Wallet);
  let wallet = await repository.findOne({ where: { userId, name } });
  if (!wallet) {
    wallet = repository.create({
      userId,
      name,
      type,
      currency: 'INR',
      balance: '0.00',
    });
  } else {
    // Never assign balance here: transaction.service is its only writer.
    wallet.type = type;
    wallet.currency = 'INR';
  }
  return repository.save(wallet);
}

interface SeedTransaction {
  title: string;
  note: string;
  type: TransactionType;
  amount: string;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
  occurredAt: string;
}

async function ensureTransaction(ownerId: string, seed: SeedTransaction): Promise<Transaction> {
  const repository = AppDataSource.getRepository(Transaction);
  const existing = await repository.findOne({
    where: { userId: ownerId, title: seed.title },
    order: { createdAt: 'ASC' },
  });

  if (!existing) {
    const created = await transactionService.create(ownerId, {
      type: seed.type,
      amount: seed.amount,
      title: seed.title,
      note: seed.note,
      walletId: seed.walletId,
      toWalletId: seed.toWalletId,
      categoryId: seed.categoryId,
      occurredAt: seed.occurredAt,
    });
    return repository.findOneByOrFail({ id: created.id });
  }

  // A recorded monthly-plan or liability-payment row is protected from generic mutation. The demo
  // fixture owns those fields after linking, so a rerun keeps the already-correct ledger row intact.
  if (existing.monthlyPlanId || existing.liabilityId) return existing;

  // Reusing update proves the same undo-old/apply-new path used by the API and keeps a rerun
  // balance-neutral even if the demo fixture's dates or fields were partially edited.
  await transactionService.update(ownerId, existing.id, {
    type: seed.type,
    amount: seed.amount,
    title: seed.title,
    note: seed.note,
    walletId: seed.walletId,
    toWalletId: seed.toWalletId ?? null,
    categoryId: seed.categoryId ?? null,
    occurredAt: seed.occurredAt,
  });
  return repository.findOneByOrFail({ id: existing.id });
}

interface SeedMonthlyPlan {
  type: MonthlyPlanType;
  kind: MonthlyPlanKind;
  title: string;
  amount: string;
  dueDay: number;
  startMonth: string;
  defaultWalletId: string;
  categoryId: string;
  note: string;
}

async function ensureMonthlyPlan(ownerId: string, seed: SeedMonthlyPlan): Promise<MonthlyPlan> {
  const repository = AppDataSource.getRepository(MonthlyPlan);
  const existing = await repository.findOne({ where: { userId: ownerId, title: seed.title } });
  if (!existing) {
    const created = await monthlyPlanService.create(ownerId, {
      ...seed,
      endMonth: null,
      isActive: true,
    });
    return repository.findOneByOrFail({ id: created.id });
  }
  if (existing.type !== seed.type || existing.kind !== seed.kind || existing.liabilityId) {
    throw new Error(`Demo monthly plan has an incompatible existing shape: ${seed.title}`);
  }
  await monthlyPlanService.update(ownerId, existing.id, {
    title: seed.title,
    amount: seed.amount,
    dueDay: seed.dueDay,
    startMonth: seed.startMonth,
    endMonth: null,
    isActive: true,
    defaultWalletId: seed.defaultWalletId,
    categoryId: seed.categoryId,
    note: seed.note,
  });
  return repository.findOneByOrFail({ id: existing.id });
}

async function ensureGoal(
  userId: string,
  name: string,
  targetAmount: string,
  savedAmount: string,
  status: GoalStatus,
): Promise<Goal> {
  const repository = AppDataSource.getRepository(Goal);
  const goal = await repository.findOne({ where: { userId, name } });
  if (!goal) {
    const created = await goalService.create(userId, {
      name,
      targetAmount,
    });
    if (savedAmount !== '0.00') {
      // On a fresh seed this deliberately exercises the real contribution/completion rule:
      // the laptop goal becomes ACHIEVED because its contribution reaches the target.
      await goalService.contribute(userId, created.id, savedAmount);
    }
    const seeded = await repository.findOne({ where: { id: created.id } });
    if (!seeded) throw new Error(`Failed to reload seeded goal: ${name}`);
    return seeded;
  }
  goal.targetAmount = targetAmount;
  goal.savedAmount = savedAmount;
  goal.targetDate = null;
  goal.status = status;
  return repository.save(goal);
}

async function ensureAsset(
  userId: string,
  name: string,
  kind: AssetKind,
  value: string,
  asOf: string,
  note: string,
): Promise<Asset> {
  const repository = AppDataSource.getRepository(Asset);
  const existing = await repository.findOne({ where: { userId, name } });
  if (!existing) {
    const created = await portfolioService.createAsset(userId, {
      name,
      kind,
      value,
      asOf,
      note,
    });
    const seeded = await repository.findOne({ where: { id: created.id } });
    if (!seeded) throw new Error(`Failed to reload seeded asset: ${name}`);
    return seeded;
  }
  await portfolioService.updateAsset(userId, existing.id, { kind, value, asOf, note });
  return (await repository.findOne({ where: { id: existing.id } }))!;
}

async function ensureLiability(
  userId: string,
  name: string,
  kind: LiabilityKind,
  balance: string,
  monthlyPayment: string,
  asOf: string,
  note: string,
): Promise<Liability> {
  const repository = AppDataSource.getRepository(Liability);
  const existing = await repository.findOne({ where: { userId, name } });
  if (!existing) {
    const created = await portfolioService.createLiability(userId, {
      name,
      kind,
      balance,
      monthlyPayment,
      asOf,
      note,
    });
    const seeded = await repository.findOne({ where: { id: created.id } });
    if (!seeded) throw new Error(`Failed to reload seeded liability: ${name}`);
    return seeded;
  }
  await portfolioService.updateLiability(userId, existing.id, {
    kind,
    balance,
    monthlyPayment,
    asOf,
    note,
  });
  return (await repository.findOne({ where: { id: existing.id } }))!;
}

async function ensureAdvisorFoundation(
  admin: User,
  advisor: User,
): Promise<{ profile: AdvisorProfile; service: Service }> {
  const applicationRepository = AppDataSource.getRepository(AdvisorApplication);
  let application = await applicationRepository.findOne({
    where: { userId: advisor.id, status: AdvisorApplicationStatus.APPROVED },
    order: { createdAt: 'ASC' },
  });
  application ??= await applicationRepository.findOne({
    where: { userId: advisor.id },
    order: { createdAt: 'ASC' },
  });
  if (!application) {
    application = applicationRepository.create({ userId: advisor.id });
  }
  application.pitch = 'Experienced budgeting coach focused on practical, accountable action plans.';
  application.status = AdvisorApplicationStatus.APPROVED;
  application.reviewedByAdminId = admin.id;
  application.decidedAt ??= new Date();
  await applicationRepository.save(application);

  const profileRepository = AppDataSource.getRepository(AdvisorProfile);
  let profile = await profileRepository.findOne({ where: { userId: advisor.id } });
  if (!profile) profile = profileRepository.create({ userId: advisor.id });
  profile.headline = 'Practical budgeting coach for students and early-career professionals';
  profile.bio =
    'I help clients build realistic budgets, control everyday spending, and turn goals into weekly actions.';
  profile.expertiseTags = ['budgeting', 'saving', 'student-finance'];
  profile.isOpenForWork = true;
  // Recomputed from the Review table after the demo review is ensured.
  profile.ratingAvg ??= '0.00';
  profile.ratingCount ??= 0;
  profile = await profileRepository.save(profile);

  const serviceRepository = AppDataSource.getRepository(Service);
  const title = 'Personal finance starter review';
  let service = await serviceRepository.findOne({ where: { advisorId: advisor.id, title } });
  if (!service) service = serviceRepository.create({ advisorId: advisor.id, title });
  service.description =
    'A focused review of spending, budgets, and savings goals with concrete next steps.';
  service.pricingType = ServicePricingType.ONE_TIME;
  service.amount = '999.00';
  service.interval = null;
  service.isActive = true;
  service = await serviceRepository.save(service);

  return { profile, service };
}

async function ensureMarketplaceDemo(
  member: User,
  advisor: User,
  service: Service,
  profile: AdvisorProfile,
): Promise<void> {
  const engagementRepository = AppDataSource.getRepository(Engagement);
  let engagement = await engagementRepository.findOne({
    where: {
      memberId: member.id,
      advisorId: advisor.id,
      status: In([EngagementStatus.REQUESTED, EngagementStatus.ACTIVE]),
    },
    order: { createdAt: 'ASC' },
  });
  if (!engagement) {
    engagement = engagementRepository.create({
      memberId: member.id,
      advisorId: advisor.id,
    });
  }
  engagement.serviceId = service.id;
  engagement.status = EngagementStatus.ACTIVE;
  engagement.startedAt ??= new Date();
  engagement.endedAt = null;
  engagement = await engagementRepository.save(engagement);

  const paymentRepository = AppDataSource.getRepository(Payment);
  const payments = await paymentRepository.find({
    where: { engagementId: engagement.id },
    order: { createdAt: 'ASC' },
  });
  if (payments.length > 1) {
    throw new Error(
      `Demo engagement ${engagement.id} has duplicate payments. Seed stopped without deleting data.`,
    );
  }
  let payment = payments[0];
  if (!payment) {
    payment = paymentRepository.create({
      engagementId: engagement.id,
      memberId: member.id,
      advisorId: advisor.id,
    });
  }
  payment.amount = service.amount;
  payment.type = PaymentType.ONE_TIME;
  payment.status = PaymentStatus.SIMULATED_PAID;
  payment.nextChargeAt = null;
  payment.paidAt ??= new Date();
  await paymentRepository.save(payment);

  const recommendationRepository = AppDataSource.getRepository(Recommendation);
  const recommendationTitle = 'Set a weekly discretionary-spending cap';
  let recommendation = await recommendationRepository.findOne({
    where: { engagementId: engagement.id, title: recommendationTitle },
  });
  if (!recommendation) {
    recommendation = recommendationRepository.create({
      engagementId: engagement.id,
      title: recommendationTitle,
    });
  }
  recommendation.advisorId = advisor.id;
  recommendation.memberId = member.id;
  recommendation.body =
    'Choose one weekly cap for eating out and entertainment, then review it every Sunday.';
  recommendation.topic = RecommendationTopic.SPENDING;
  recommendation.status = RecommendationStatus.OPEN;
  await recommendationRepository.save(recommendation);

  const reviewRepository = AppDataSource.getRepository(Review);
  let review = await reviewRepository.findOne({ where: { engagementId: engagement.id } });
  if (!review) review = reviewRepository.create({ engagementId: engagement.id });
  review.memberId = member.id;
  review.advisorId = advisor.id;
  review.rating = 5;
  review.comment = 'Clear, practical advice that made my monthly plan much easier to follow.';
  await reviewRepository.save(review);

  const aggregate = await reviewRepository
    .createQueryBuilder('review')
    .select('COUNT(*)', 'count')
    .addSelect('ROUND(AVG(review.rating)::numeric, 2)', 'average')
    .where('review.advisorId = :advisorId', { advisorId: advisor.id })
    .getRawOne<{ count: string; average: string }>();
  profile.ratingCount = Number(aggregate?.count ?? 0);
  profile.ratingAvg = aggregate?.average ?? '0.00';
  await AppDataSource.getRepository(AdvisorProfile).save(profile);
}

async function seed(): Promise<void> {
  const adminEmail = env.adminEmail?.trim().toLowerCase();
  const adminPassword = env.adminPassword;
  const adminName = env.adminName;
  if (!adminEmail || !adminPassword || !adminName) {
    throw new Error('Missing ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME in .env');
  }
  const reservedDemoEmails: readonly string[] = [
    DEMO_CREDENTIALS.member.email,
    DEMO_CREDENTIALS.advisor.email,
  ];
  if (reservedDemoEmails.includes(adminEmail)) {
    throw new Error(
      'ADMIN_EMAIL must be different from the deterministic member/advisor demo emails.',
    );
  }

  await AppDataSource.initialize();
  try {
    const admin = await ensureUser({
      email: adminEmail,
      password: adminPassword,
      fullName: adminName,
      role: UserRole.ADMIN,
    });
    const advisor = await ensureUser({ ...DEMO_CREDENTIALS.advisor, role: UserRole.ADVISOR });
    const member = await ensureUser({ ...DEMO_CREDENTIALS.member, role: UserRole.MEMBER });

    const salary = await ensureSystemCategory('Salary', CategoryKind.INCOME);
    const groceries = await ensureSystemCategory('Food & Groceries', CategoryKind.EXPENSE);
    const utilities = await ensureSystemCategory('Utilities & Bills', CategoryKind.EXPENSE);
    await ensureSystemCategory('Transport', CategoryKind.EXPENSE);

    const bank = await ensureWallet(member.id, 'Demo Bank Account', WalletType.BANK);
    const cash = await ensureWallet(member.id, 'Demo Cash Wallet', WalletType.CASH);

    const today = portfolioToday();
    const ledgerToday = new Date().toISOString().slice(0, 10);
    const currentMonth = `${today.slice(0, 7)}-01`;
    const salaryTransaction = await ensureTransaction(member.id, {
      title: '[Demo] Monthly salary',
      note: 'Seeded income transaction.',
      type: TransactionType.INCOME,
      amount: '50000.00',
      walletId: bank.id,
      categoryId: salary.id,
      occurredAt: currentMonth,
    });
    await ensureTransaction(member.id, {
      title: '[Demo] Grocery shopping',
      note: 'Seeded expense transaction.',
      type: TransactionType.EXPENSE,
      amount: '3500.00',
      walletId: bank.id,
      categoryId: groceries.id,
      occurredAt: ledgerToday,
    });

    const salaryPlan = await ensureMonthlyPlan(member.id, {
      type: MonthlyPlanType.INCOME,
      kind: MonthlyPlanKind.SALARY,
      title: '[Demo] Monthly salary',
      amount: '50000.00',
      dueDay: 1,
      startMonth: today.slice(0, 7),
      defaultWalletId: bank.id,
      categoryId: salary.id,
      note: 'Expected monthly salary; recorded manually when received.',
    });
    // Provenance only: the existing seeded transaction already changed the wallet exactly once.
    await AppDataSource.getRepository(Transaction).update(
      { id: salaryTransaction.id, userId: member.id },
      { monthlyPlanId: salaryPlan.id, scheduleMonth: currentMonth },
    );
    await ensureMonthlyPlan(member.id, {
      type: MonthlyPlanType.EXPENSE,
      kind: MonthlyPlanKind.BILL,
      title: '[Demo] Internet bill',
      amount: '899.00',
      dueDay: Number(today.slice(8, 10)),
      startMonth: today.slice(0, 7),
      defaultWalletId: bank.id,
      categoryId: utilities.id,
      note: 'Expected monthly bill; intentionally left due for the demo.',
    });
    await ensureTransaction(member.id, {
      title: '[Demo] Bank to cash transfer',
      note: 'Seeded transfer between two owned wallets.',
      type: TransactionType.TRANSFER,
      amount: '5000.00',
      walletId: bank.id,
      toWalletId: cash.id,
      occurredAt: ledgerToday,
    });
    await ensureTransaction(member.id, {
      title: '[Demo] Cash reconciliation',
      note: 'Seeded signed adjustment after counting cash.',
      type: TransactionType.ADJUSTMENT,
      amount: '-250.00',
      walletId: cash.id,
      occurredAt: ledgerToday,
    });

    if (
      !(await walletService.balanceMatchesLedger(member.id, bank.id)) ||
      !(await walletService.balanceMatchesLedger(member.id, cash.id))
    ) {
      throw new Error('Demo wallet balance reconciliation failed; no balance was overwritten.');
    }

    const budgetRepository = AppDataSource.getRepository(Budget);
    let budget = await budgetRepository.findOne({
      where: { userId: member.id, categoryId: groceries.id, month: currentMonth },
    });
    if (!budget) {
      budget = budgetRepository.create({
        userId: member.id,
        categoryId: groceries.id,
        month: currentMonth,
      });
    }
    budget.amountLimit = '10000.00';
    await budgetRepository.save(budget);

    await ensureGoal(member.id, '[Demo] Emergency fund', '20000.00', '5000.00', GoalStatus.ACTIVE);
    await ensureGoal(member.id, '[Demo] New laptop', '30000.00', '30000.00', GoalStatus.ACHIEVED);

    await ensureAsset(
      member.id,
      '[Demo] Gold holding',
      AssetKind.INVESTMENT,
      '50000.00',
      today,
      'Manually valued portfolio asset in the member base currency.',
    );
    await ensureLiability(
      member.id,
      '[Demo] Education loan',
      LiabilityKind.LOAN,
      '20000.00',
      '2500.00',
      today,
      'Outstanding balance entered manually in the member base currency.',
    );

    const { profile, service } = await ensureAdvisorFoundation(admin, advisor);
    await ensureMarketplaceDemo(member, advisor, service, profile);

    const bankView = await walletService.getForOwner(member.id, bank.id);
    const cashView = await walletService.getForOwner(member.id, cash.id);
    const portfolioView = await portfolioService.summaryForOwner(member.id);
    console.log('FinPilot demo seed is ready (safe to run again).');
    console.log(`Admin:   ${adminEmail} / ADMIN_PASSWORD from server/.env`);
    console.log(
      `Advisor: ${DEMO_CREDENTIALS.advisor.email} / ${DEMO_CREDENTIALS.advisor.password}`,
    );
    console.log(`Member:  ${DEMO_CREDENTIALS.member.email} / ${DEMO_CREDENTIALS.member.password}`);
    console.log(`Demo balances: bank ${bankView.balance} INR; cash ${cashView.balance} INR.`);
    console.log(`Demo net worth: ${portfolioView.netWorth} ${portfolioView.currency}.`);
    console.log('Payments are simulated; no real money was charged.');
  } finally {
    await AppDataSource.destroy();
  }
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exitCode = 1;
});
