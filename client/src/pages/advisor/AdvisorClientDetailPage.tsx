import { useParams, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CreditCard,
  Eye,
  Landmark,
  ListChecks,
  LockKeyhole,
  Scale,
  WalletCards,
} from 'lucide-react';
import { AppShell, PageIntro, SectionHeader } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { Money } from '../../components/Money';
import { ProgressBar } from '../../components/ProgressBar';
import { RecommendationComposer } from '../../components/RecommendationComposer';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import {
  advisorMembersApi,
  engagementsApi,
  getApiErrorCode,
  recommendationsApi,
} from '../../services';
import { useResource } from '../../hooks/useResource';

function currentMonthRange() {
  const dateTo = new Date().toISOString().slice(0, 10);
  return { dateFrom: `${dateTo.slice(0, 7)}-01`, dateTo };
}

function readablePortfolioKind(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(' ');
}

function readablePortfolioDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(parsed);
}

export default function AdvisorClientDetailPage() {
  const { memberId = '' } = useParams();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const engagementId = params.get('engagementId') ?? '';
  const requestedCurrency = params.get('currency');
  const fallbackCurrency =
    requestedCurrency && /^[A-Z]{3}$/.test(requestedCurrency) ? requestedCurrency : 'INR';
  const range = currentMonthRange();
  const summary = useResource(
    () => advisorMembersApi.getMemberSummary(memberId, range),
    [memberId, range.dateFrom, range.dateTo],
  );
  const transactions = useResource(
    () =>
      advisorMembersApi.listMemberTransactions(memberId, {
        page: 1,
        pageSize: 20,
        sort: 'occurredAt:desc',
      }),
    [memberId],
  );
  const budgets = useResource(() => advisorMembersApi.listMemberBudgets(memberId), [memberId]);
  const goals = useResource(() => advisorMembersApi.listMemberGoals(memberId), [memberId]);
  const portfolio = useResource(() => advisorMembersApi.getMemberPortfolio(memberId), [memberId]);
  const recommendations = useResource(
    () =>
      engagementId
        ? recommendationsApi.listRecommendations({ engagementId, direction: 'SENT' })
        : Promise.resolve({ data: [], page: 1, pageSize: 0, total: 0 }),
    [engagementId],
  );
  const engagement = useResource(
    () => (engagementId ? engagementsApi.getEngagement(engagementId) : Promise.resolve(null)),
    [engagementId],
  );
  const hasActiveEngagementEvidence = Boolean(
    engagement.data &&
    engagement.data.status === 'ACTIVE' &&
    engagement.data.memberId === memberId &&
    engagement.data.advisorId === user?.id,
  );
  const combinedError =
    summary.error || transactions.error || budgets.error || goals.error || portfolio.error;
  const accessEnded = getApiErrorCode(combinedError) === 'FORBIDDEN';
  const portfolioSnapshot = portfolio.data;
  const currency = portfolioSnapshot?.summary.currency ?? fallbackCurrency;
  if (accessEnded)
    return (
      <AppShell title="Client access ended" eyebrow="Provider area">
        <div className="async-state">
          <div className="state-copy">
            <LockKeyhole size={35} color="var(--danger)" />
            <h2>Read-only access has ended</h2>
            <p>The engagement is no longer ACTIVE. Layer 3 correctly returned 403 on this read.</p>
          </div>
        </div>
      </AppShell>
    );
  return (
    <AppShell title="Client finance view" eyebrow="Provider area">
      <div className="readonly-banner">
        <Eye size={19} /> Read-only — you can view this engaged member's summary, transactions,
        budgets, goals, assets, liabilities, and net worth. No finance write route exists here.
      </div>
      <PageIntro>
        Every panel calls owner-scoped finance queries after the shared active-engagement assertion.
        Portfolio values remain manual and use the member's base currency.
      </PageIntro>
      <div className="grid grid-3">
        <AsyncBoundary
          loading={summary.loading}
          error={summary.error}
          onRetry={summary.reload}
          isEmpty={!summary.data}
          emptyMedia={false}
        >
          <StatCard
            label="Income"
            value={<Money amount={summary.data?.income} currency={currency} />}
            tone="positive"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={summary.loading}
          error={summary.error}
          onRetry={summary.reload}
          isEmpty={!summary.data}
          emptyMedia={false}
        >
          <StatCard
            label="Expense"
            value={<Money amount={summary.data?.expense} currency={currency} />}
            tone="negative"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={summary.loading}
          error={summary.error}
          onRetry={summary.reload}
          isEmpty={!summary.data}
          emptyMedia={false}
        >
          <StatCard
            label="Net"
            value={<Money amount={summary.data?.net} currency={currency} />}
            tone="brand"
          />
        </AsyncBoundary>
      </div>

      <section className="section">
        <SectionHeader
          title="Portfolio & net worth"
          description="Server-calculated from base-currency accounts and the member's latest manual values"
        />
        <AsyncBoundary
          loading={portfolio.loading}
          error={portfolio.error}
          onRetry={portfolio.reload}
          isEmpty={!portfolioSnapshot}
          emptyTitle="Portfolio unavailable"
          emptyMedia={false}
          minHeight={180}
        >
          {portfolioSnapshot && (
            <>
              <div className="grid grid-4">
                <StatCard
                  label="Net worth"
                  value={
                    <Money
                      amount={portfolioSnapshot.summary.netWorth}
                      currency={portfolioSnapshot.summary.currency}
                    />
                  }
                  supportingText="Accounts + assets − liabilities"
                  icon={<Scale size={19} />}
                  tone={
                    portfolioSnapshot.summary.netWorth.trim().startsWith('-') ? 'negative' : 'brand'
                  }
                />
                <StatCard
                  label="Account balance"
                  value={
                    <Money
                      amount={portfolioSnapshot.summary.walletBalance}
                      currency={portfolioSnapshot.summary.currency}
                    />
                  }
                  icon={<WalletCards size={19} />}
                />
                <StatCard
                  label="Asset value"
                  value={
                    <Money
                      amount={portfolioSnapshot.summary.assetValue}
                      currency={portfolioSnapshot.summary.currency}
                    />
                  }
                  supportingText={`${portfolioSnapshot.summary.assetCount} asset${portfolioSnapshot.summary.assetCount === 1 ? '' : 's'}`}
                  icon={<Building2 size={19} />}
                  tone="positive"
                />
                <StatCard
                  label="Liability balance"
                  value={
                    <Money
                      amount={portfolioSnapshot.summary.liabilityBalance}
                      currency={portfolioSnapshot.summary.currency}
                    />
                  }
                  supportingText={`${portfolioSnapshot.summary.liabilityCount} liabilit${portfolioSnapshot.summary.liabilityCount === 1 ? 'y' : 'ies'}`}
                  icon={<Landmark size={19} />}
                  tone="negative"
                />
              </div>

              {portfolioSnapshot.summary.excludedWalletCount > 0 && (
                <p className="portfolio-currency-note" role="note">
                  {portfolioSnapshot.summary.excludedWalletCount} other-currency account
                  {portfolioSnapshot.summary.excludedWalletCount === 1 ? ' is' : 's are'} excluded;
                  no exchange-rate conversion is applied.
                </p>
              )}

              <div className="dashboard-grid portfolio-readonly-grid">
                <section className="card dashboard-span-6">
                  <SectionHeader title="Assets" description="Manual values; view only" />
                  {portfolioSnapshot.assets.length ? (
                    <div className="list portfolio-readonly-list">
                      {portfolioSnapshot.assets.map((asset) => (
                        <div className="list-row" key={asset.id}>
                          <span className="row-icon">
                            <Building2 size={17} aria-hidden="true" />
                          </span>
                          <div className="row-main">
                            <strong>{asset.name}</strong>
                            <small>
                              {readablePortfolioKind(asset.kind)} · valued{' '}
                              {readablePortfolioDate(asset.asOf)}
                            </small>
                          </div>
                          <Money
                            amount={asset.value}
                            currency={portfolioSnapshot.summary.currency}
                            className="money"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted" style={{ margin: 0 }}>
                      No assets recorded.
                    </p>
                  )}
                </section>

                <section className="card dashboard-span-6">
                  <SectionHeader
                    title="Liabilities"
                    description="Outstanding balances; view only"
                  />
                  {portfolioSnapshot.liabilities.length ? (
                    <div className="list portfolio-readonly-list">
                      {portfolioSnapshot.liabilities.map((liability) => (
                        <div className="list-row" key={liability.id}>
                          <span className="row-icon portfolio-liability-icon">
                            <CreditCard size={17} aria-hidden="true" />
                          </span>
                          <div className="row-main">
                            <strong>{liability.name}</strong>
                            <small>
                              {readablePortfolioKind(liability.kind)} · balance{' '}
                              {readablePortfolioDate(liability.asOf)}
                            </small>
                          </div>
                          <Money
                            amount={liability.balance}
                            currency={portfolioSnapshot.summary.currency}
                            className="money money-negative"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted" style={{ margin: 0 }}>
                      No liabilities recorded.
                    </p>
                  )}
                </section>
              </div>
            </>
          )}
        </AsyncBoundary>
      </section>

      <div className="dashboard-grid section">
        <section className="card dashboard-span-7">
          <SectionHeader title="Transactions" description="Newest first; view only" />
          <AsyncBoundary
            loading={transactions.loading}
            error={transactions.error}
            onRetry={transactions.reload}
            isEmpty={!transactions.data?.data.length}
            emptyTitle="No transactions"
          >
            <div className="list">
              {transactions.data?.data.map((item) => (
                <div className="list-row" key={item.id}>
                  <span className="row-icon">{item.type.slice(0, 1)}</span>
                  <div className="row-main">
                    <strong>{item.title}</strong>
                    <small>
                      {item.type.toLowerCase()} · {item.occurredAt}
                    </small>
                  </div>
                  <Money amount={item.amount} currency={currency} />
                </div>
              ))}
            </div>
          </AsyncBoundary>
        </section>
        <section className="card dashboard-span-5">
          <SectionHeader title="Budgets" description="Computed by the server" />
          <AsyncBoundary
            loading={budgets.loading}
            error={budgets.error}
            onRetry={budgets.reload}
            isEmpty={!budgets.data?.data.length}
            emptyTitle="No budgets"
          >
            <div className="stack">
              {budgets.data?.data.map((item) => (
                <div key={item.id}>
                  <div className="split">
                    <strong>{item.category?.name ?? 'Overall'}</strong>
                    <StatusBadge status={item.status} />
                  </div>
                  <small className="muted">
                    <Money amount={item.spent} currency={currency} /> of{' '}
                    <Money amount={item.amountLimit} currency={currency} />
                  </small>
                </div>
              ))}
            </div>
          </AsyncBoundary>
        </section>
        <section className="card dashboard-span-5">
          <SectionHeader title="Goals" description="Current member progress" />
          <AsyncBoundary
            loading={goals.loading}
            error={goals.error}
            onRetry={goals.reload}
            isEmpty={!goals.data?.data.length}
            emptyTitle="No goals"
          >
            <div className="stack">
              {goals.data?.data.map((item) => (
                <div key={item.id}>
                  <div className="split">
                    <strong>{item.name}</strong>
                    <StatusBadge status={item.status} />
                  </div>
                  <ProgressBar
                    percent={
                      Number(item.targetAmount) > 0
                        ? (Number(item.savedAmount) / Number(item.targetAmount)) * 100
                        : 0
                    }
                  />
                  <small className="muted">
                    <Money amount={item.savedAmount} currency={currency} /> /{' '}
                    <Money amount={item.targetAmount} currency={currency} />
                  </small>
                </div>
              ))}
            </div>
          </AsyncBoundary>
        </section>
        <section className="card dashboard-span-7">
          <SectionHeader
            title="Compose recommendation"
            description="Only an ACTIVE engagement accepts a new action item."
          />
          <RecommendationComposer
            engagementId={engagementId}
            isActive={hasActiveEngagementEvidence}
            evidenceLoading={engagement.loading}
            evidenceError={engagement.error}
            onCreated={recommendations.reload}
          />
        </section>
      </div>
      <section className="section">
        <SectionHeader
          title="Sent recommendations"
          description="Status updates when the member completes or dismisses an item."
        />
        <AsyncBoundary
          loading={recommendations.loading}
          error={recommendations.error}
          onRetry={recommendations.reload}
          isEmpty={!recommendations.data?.data.length}
          emptyTitle="No recommendations sent"
        >
          <div className="grid grid-2">
            {recommendations.data?.data.map((item) => (
              <article className="card" key={item.id}>
                <div className="split">
                  <span className="row-icon">
                    <ListChecks size={17} />
                  </span>
                  <StatusBadge status={item.status} />
                </div>
                <h3 style={{ margin: '13px 0 5px' }}>{item.title}</h3>
                <p className="muted" style={{ margin: 0 }}>
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </AsyncBoundary>
      </section>
    </AppShell>
  );
}
