import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  ListChecks,
  WalletCards,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import budgetPulseArt from '../assets/images/budget-pulse.svg';
import collaborationArt from '../assets/images/collaboration.svg';
import financialWellnessArt from '../assets/images/financial-wellness-4.png';
import goalGrowthArt from '../assets/images/goal-growth.svg';
import ledgerEmptyArt from '../assets/images/ledger-empty.svg';
import moneyToolsArt from '../assets/images/money-tools.svg';
import { useDashboardData } from '../hooks/useDashboardData';
import { useResource } from '../hooks/useResource';
import { engagementsApi, recommendationsApi } from '../services';
import type { Budget, FinanceTransaction, Goal, MoneyAmount, Recommendation } from '../types';
import { AsyncBoundary } from './AsyncBoundary';
import { Money } from './Money';
import { ProgressBar } from './ProgressBar';
import { StatCard } from './StatCard';
import { StatusBadge } from './StatusBadge';
import { SummaryTiles } from './SummaryTiles';
import { StaticArtwork } from './StaticArtwork';

type DashboardResources = ReturnType<typeof useDashboardData>;

const decimalMoneyPattern = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/;

/** Convert the API's scale-2 decimal string to integer minor units without a JS float. */
function toMinorUnits(amount: MoneyAmount): bigint | null {
  const match = decimalMoneyPattern.exec(amount.trim());
  if (!match) return null;

  const sign = match[1] === '-' ? -1n : 1n;
  const whole = BigInt(match[2]);
  const fraction = BigInt((match[3] ?? '').padEnd(2, '0'));
  return sign * (whole * 100n + fraction);
}

/** Convert integer minor units back into the decimal-string contract consumed by `Money`. */
function fromMinorUnits(amount: bigint): MoneyAmount {
  const sign = amount < 0n ? '-' : '';
  const absolute = amount < 0n ? -amount : amount;
  return `${sign}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

function sumMoneyAmounts(amounts: MoneyAmount[]): MoneyAmount | null {
  let total = 0n;
  for (const amount of amounts) {
    const minorUnits = toMinorUnits(amount);
    if (minorUnits === null) return null;
    total += minorUnits;
  }
  return fromMinorUnits(total);
}

function progressPercent(saved: MoneyAmount, target: MoneyAmount): number {
  const savedMinor = toMinorUnits(saved);
  const targetMinor = toMinorUnits(target);
  if (savedMinor === null || targetMinor === null || savedMinor <= 0n || targetMinor <= 0n)
    return 0;

  const basisPoints = (savedMinor * 10_000n) / targetMinor;
  const boundedBasisPoints = basisPoints > 10_000n ? 10_000n : basisPoints;
  return Number(boundedBasisPoints) / 100;
}

function TransactionRows({ rows, currency }: { rows: FinanceTransaction[]; currency: string }) {
  return (
    <div className="list">
      {rows.map((transaction) => (
        <div className="list-row" key={transaction.id}>
          <span className="row-icon">
            {transaction.type === 'INCOME' ? (
              <ArrowDownRight size={18} />
            ) : (
              <ArrowUpRight size={18} />
            )}
          </span>
          <div className="row-main">
            <strong>{transaction.title}</strong>
            <small>
              {transaction.type.toLowerCase()} · {transaction.wallet?.name ?? 'Account'} ·{' '}
              {transaction.occurredAt}
            </small>
          </div>
          <Money
            amount={transaction.amount}
            currency={transaction.wallet?.currency ?? currency}
            className={`money ${transaction.type === 'INCOME' ? 'money-positive' : transaction.type === 'EXPENSE' ? 'money-negative' : ''}`}
          />
        </div>
      ))}
    </div>
  );
}

function BudgetRows({ rows, currency }: { rows: Budget[]; currency: string }) {
  return (
    <div className="stack">
      {rows.slice(0, 4).map((budget) => (
        <div key={budget.id}>
          <div className="split" style={{ marginBottom: 7 }}>
            <div>
              <strong>{budget.category?.name ?? 'Overall budget'}</strong>
              <br />
              <small className="muted">Remaining: </small>
              <Money amount={budget.remaining} currency={currency} className="muted" />
            </div>
            <StatusBadge status={budget.status} />
          </div>
          <ProgressBar
            percent={progressPercent(budget.spent, budget.amountLimit)}
            showValue={false}
            tone={
              budget.status === 'OVER' ? 'danger' : budget.status === 'NEAR' ? 'warning' : 'brand'
            }
          />
          <small className="muted">
            <Money amount={budget.spent} currency={currency} /> spent of{' '}
            <Money amount={budget.amountLimit} currency={currency} />
          </small>
        </div>
      ))}
    </div>
  );
}

function GoalRows({ rows, currency }: { rows: Goal[]; currency: string }) {
  return (
    <div className="stack">
      {rows.slice(0, 4).map((goal) => (
        <div key={goal.id}>
          <div className="split" style={{ marginBottom: 7 }}>
            <strong>{goal.name}</strong>
            <StatusBadge status={goal.status} />
          </div>
          <ProgressBar percent={progressPercent(goal.savedAmount, goal.targetAmount)} showValue />
          <small className="muted">
            <Money amount={goal.savedAmount} currency={currency} /> of{' '}
            <Money amount={goal.targetAmount} currency={currency} />
          </small>
        </div>
      ))}
    </div>
  );
}

function ActionRows({ rows }: { rows: Recommendation[] }) {
  return (
    <div className="list">
      {rows.slice(0, 4).map((item) => (
        <div className="list-row" key={item.id}>
          <span className="row-icon">
            <ListChecks size={18} />
          </span>
          <div className="row-main">
            <strong>{item.title}</strong>
            <small>{item.topic.toLowerCase()}</small>
          </div>
          <StatusBadge status={item.status} />
        </div>
      ))}
    </div>
  );
}

export function IncomeVsExpensePanel({
  summary,
  currentMonthTransactions,
  range,
  currency,
}: {
  summary: DashboardResources['summary'];
  currentMonthTransactions: DashboardResources['currentMonthTransactions'];
  range: DashboardResources['range'];
  currency: string;
}) {
  const retry = () => {
    void summary.reload();
    void currentMonthTransactions.reload();
  };

  return (
    <section className="dashboard-span-8" aria-label="Income versus expense this month">
      <SummaryTiles
        data={summary.data}
        currency={currency}
        loading={summary.loading || currentMonthTransactions.loading}
        error={summary.error || currentMonthTransactions.error}
        onRetry={retry}
        dateFrom={range.dateFrom}
        dateTo={range.dateTo}
        scopeLabel="this month"
        isEmpty={currentMonthTransactions.data?.total === 0}
        emptyTitle="No transactions this month yet"
        emptyMessage="Record your first transaction to see this month's income and spending."
        emptyMedia={<StaticArtwork src={ledgerEmptyArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/transactions">
            Record a transaction
          </Link>
        }
      />
    </section>
  );
}

export function TotalBalanceTile({
  resource,
  currency,
}: {
  resource: DashboardResources['wallets'];
  currency: string;
}) {
  const wallets = resource.data?.data ?? [];
  const sameCurrencyWallets = wallets.filter(
    (wallet) => wallet.currency.toUpperCase() === currency.toUpperCase(),
  );
  const excludedCount = wallets.length - sameCurrencyWallets.length;
  const totalBalance = sumMoneyAmounts(sameCurrencyWallets.map((wallet) => wallet.balance));

  return (
    <div className="dashboard-span-4">
      <AsyncBoundary
        loading={resource.loading}
        error={resource.error}
        onRetry={resource.reload}
        isEmpty={!wallets.length}
        emptyTitle="No accounts yet"
        emptyMessage="Create an account to start tracking a balance."
        emptyMedia={<StaticArtwork src={moneyToolsArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/accounts">
            Create an account
          </Link>
        }
        minHeight={130}
      >
        <StatCard
          label="Total balance"
          value={<Money amount={totalBalance} currency={currency} />}
          supportingText={
            excludedCount
              ? `${sameCurrencyWallets.length} ${currency} account${sameCurrencyWallets.length === 1 ? '' : 's'} · ${excludedCount} other-currency account${excludedCount === 1 ? '' : 's'} excluded`
              : `Across ${sameCurrencyWallets.length} account${sameCurrencyWallets.length === 1 ? '' : 's'}`
          }
          icon={<WalletCards size={20} />}
        />
      </AsyncBoundary>
    </div>
  );
}

export function RecentTransactionsPanel({
  resource,
  currency,
}: {
  resource: DashboardResources['recentTransactions'];
  currency: string;
}) {
  return (
    <section className="card panel dashboard-span-7">
      <div className="section-header">
        <div>
          <h2>Recent transactions</h2>
          <p>Your five newest ledger entries</p>
        </div>
        <Link to="/transactions" className="button button-ghost button-small">
          View all
        </Link>
      </div>
      <AsyncBoundary
        loading={resource.loading}
        error={resource.error}
        onRetry={resource.reload}
        isEmpty={!resource.data?.data.length}
        emptyTitle="No transactions yet"
        emptyMessage="Record your first transaction to begin your ledger."
        emptyMedia={<StaticArtwork src={ledgerEmptyArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/transactions">
            Record a transaction
          </Link>
        }
      >
        <TransactionRows rows={resource.data?.data ?? []} currency={currency} />
      </AsyncBoundary>
    </section>
  );
}

export function BudgetStatusPanel({
  resource,
  month,
  currency,
}: {
  resource: DashboardResources['budgets'];
  month: string;
  currency: string;
}) {
  const currentMonthBudgets =
    resource.data?.data.filter((budget) => budget.month.slice(0, 7) === month) ?? [];

  return (
    <section className="card panel dashboard-span-5">
      <div className="section-header">
        <div>
          <h2>Budget pulse</h2>
          <p>This month's server-computed status</p>
        </div>
        <Link to="/budgets" className="button button-ghost button-small">
          Manage
        </Link>
      </div>
      <AsyncBoundary
        loading={resource.loading}
        error={resource.error}
        onRetry={resource.reload}
        isEmpty={!currentMonthBudgets.length}
        emptyTitle="No budgets this month"
        emptyMessage="Set a monthly limit to give every rupee a job."
        emptyMedia={<StaticArtwork src={budgetPulseArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/budgets">
            Create a budget
          </Link>
        }
      >
        <BudgetRows rows={currentMonthBudgets} currency={currency} />
      </AsyncBoundary>
    </section>
  );
}

export function GoalProgressPanel({
  resource,
  currency,
}: {
  resource: DashboardResources['goals'];
  currency: string;
}) {
  const visibleGoals = resource.data?.data.filter((goal) => goal.status !== 'ARCHIVED') ?? [];

  return (
    <section className="card panel dashboard-span-6">
      <div className="section-header">
        <div>
          <h2>Goal progress</h2>
          <p>Contributions auto-achieve a reached goal</p>
        </div>
        <Link to="/goals" className="button button-ghost button-small">
          All goals
        </Link>
      </div>
      <AsyncBoundary
        loading={resource.loading}
        error={resource.error}
        onRetry={resource.reload}
        isEmpty={!visibleGoals.length}
        emptyTitle="No savings goals"
        emptyMessage="Create a goal and build momentum one contribution at a time."
        emptyMedia={<StaticArtwork src={goalGrowthArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/goals">
            Create a goal
          </Link>
        }
      >
        <GoalRows rows={visibleGoals} currency={currency} />
      </AsyncBoundary>
    </section>
  );
}

function AdvisorActivityPanel() {
  const recommendations = useResource(
    () => recommendationsApi.listRecommendations({ direction: 'RECEIVED' }),
    [],
  );
  const engagements = useResource(
    () => engagementsApi.listEngagements({ perspective: 'CLIENT', page: 1, pageSize: 5 }),
    [],
  );

  return (
    <section className="card panel dashboard-span-6">
      <div className="section-header">
        <div>
          <h2>My advisor</h2>
          <p>Engagements and action items in one place</p>
        </div>
        <Link to="/engagements" className="button button-ghost button-small">
          Open
        </Link>
      </div>
      <AsyncBoundary
        loading={recommendations.loading || engagements.loading}
        error={recommendations.error || engagements.error}
        onRetry={() => {
          void recommendations.reload();
          void engagements.reload();
        }}
        isEmpty={!recommendations.data?.data.length && !engagements.data?.data.length}
        emptyTitle="No advisor activity"
        emptyMessage="Discover an approved advisor when you want extra accountability."
        emptyMedia={<StaticArtwork src={collaborationArt} variant="empty" />}
        emptyAction={
          <Link className="button button-primary button-small" to="/advisors">
            Discover advisors
          </Link>
        }
      >
        <div className="stack">
          {!!engagements.data?.data.length && (
            <div className="cluster">
              {engagements.data.data.slice(0, 3).map((item) => (
                <StatusBadge
                  key={item.id}
                  status={item.status}
                  label={`Engagement ${item.status.toLowerCase()}`}
                />
              ))}
            </div>
          )}
          <ActionRows rows={recommendations.data?.data ?? []} />
          {!!recommendations.data?.data.filter((item) => item.status === 'COMPLETED').length && (
            <p className="muted" style={{ margin: 0 }}>
              <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom' }} />{' '}
              {recommendations.data.data.filter((item) => item.status === 'COMPLETED').length}{' '}
              completed
            </p>
          )}
        </div>
      </AsyncBoundary>
    </section>
  );
}

export function FinanceOverview({ includeHero = true }: { includeHero?: boolean }) {
  const { user } = useAuth();
  const currency = user?.baseCurrency ?? 'INR';
  const dashboard = useDashboardData();

  return (
    <div className="stack">
      {includeHero && (
        <section className="dashboard-hero">
          <div>
            <p className="eyebrow">Your financial cockpit</p>
            <h2>Good to see you, {user?.fullName?.split(' ')[0] ?? 'member'}.</h2>
            <p>
              Track this month, stay close to your goals, and turn your numbers into practical next
              steps.
            </p>
            <div className="cluster">
              <Link className="button button-primary" to="/transactions">
                Add transaction
              </Link>
              <Link className="button button-secondary" to="/advisors">
                <Compass size={17} /> Find an advisor
              </Link>
            </div>
          </div>
          {/* <StaticArtwork src={financialWellnessArt} variant="hero" eager /> */}
          <img
            src={financialWellnessArt}
            alt=""
            className="dashboard-artwork"
          />
        </section>
      )}

      <div className="dashboard-grid">
        <IncomeVsExpensePanel
          summary={dashboard.summary}
          currentMonthTransactions={dashboard.currentMonthTransactions}
          range={dashboard.range}
          currency={currency}
        />
        <TotalBalanceTile resource={dashboard.wallets} currency={currency} />
      </div>

      <div className="dashboard-grid">
        <RecentTransactionsPanel resource={dashboard.recentTransactions} currency={currency} />
        <BudgetStatusPanel
          resource={dashboard.budgets}
          month={dashboard.range.dateFrom.slice(0, 7)}
          currency={currency}
        />
        <GoalProgressPanel resource={dashboard.goals} currency={currency} />
        <AdvisorActivityPanel />
      </div>
    </div>
  );
}
