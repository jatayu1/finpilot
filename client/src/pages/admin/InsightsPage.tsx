import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartNoAxesCombined, Flag, Handshake, UsersRound } from 'lucide-react';
import { AppShell, PageIntro, SectionHeader } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { Money } from '../../components/Money';
import { SimulatedPaymentBadge } from '../../components/SimulatedPaymentBadge';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatCard } from '../../components/StatCard';
import { adminApi } from '../../services';
import { useResource } from '../../hooks/useResource';
import aggregateAnalyticsArt from '../../assets/images/aggregate-analytics.svg';

const colors = ['#2f6b5f', '#e99648', '#58718f'];

export default function InsightsPage() {
  const insights = useResource(() => adminApi.getInsights(), []);
  const roleData = Object.entries(insights.data?.usersByRole ?? {}).map(([name, value]) => ({
    name,
    value,
  }));
  const ratingValue = insights.data?.ratingDistribution;
  const ratingData = Array.isArray(ratingValue)
    ? ratingValue.map((item) => ({ rating: `${item.rating}★`, count: item.count }))
    : Object.entries(ratingValue ?? {}).map(([rating, count]) => ({ rating: `${rating}★`, count }));
  return (
    <AppShell
      title="Aggregate insights"
      eyebrow="Platform operations"
      actions={<SimulatedPaymentBadge />}
    >
      <PageIntro>
        These are platform-wide counts and sums only. No chart or response includes a named member's
        wallets, transactions, budgets, goals, or finance summary.
      </PageIntro>
      <AsyncBoundary
        loading={insights.loading}
        error={insights.error}
        onRetry={insights.reload}
        isEmpty={!insights.data}
        emptyTitle="No insight data"
      >
        {insights.data && (
          <div className="stack">
            <div className="grid grid-4">
              <StatCard
                label="Total users"
                value={roleData.reduce((sum, item) => sum + Number(item.value ?? 0), 0)}
                icon={<UsersRound size={20} />}
              />
              <StatCard
                label="Active engagements"
                value={insights.data.activeEngagements}
                icon={<Handshake size={20} />}
                tone="brand"
              />
              <StatCard
                label="Open reports"
                value={insights.data.openReports}
                icon={<Flag size={20} />}
                tone="negative"
              />
              <StatCard
                label="Simulated GMV"
                value={<Money amount={insights.data.simulatedGmv} currency="INR" />}
                icon={<ChartNoAxesCombined size={20} />}
                supportingText="No real money"
              />
            </div>
            <div className="grid grid-2">
              <section className="card">
                <SectionHeader
                  title="Users by role"
                  description="Current database role distribution"
                />
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={roleData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={90}
                        paddingAngle={3}
                      >
                        {roleData.map((item, index) => (
                          <Cell key={item.name} fill={colors[index % colors.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="chart-legend">
                  {roleData.map((item, index) => (
                    <span key={item.name}>
                      <span
                        className="legend-dot"
                        style={{ background: colors[index % colors.length] }}
                      />
                      {item.name.toLowerCase()}: {item.value}
                    </span>
                  ))}
                </div>
              </section>
              <section className="card">
                <SectionHeader
                  title="Rating distribution"
                  description="Verified reviews grouped from 1 to 5"
                />
                <div className="chart-wrap">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ratingData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--border)"
                      />
                      <XAxis dataKey="rating" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#2f6b5f" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>
            <StaticArtwork src={aggregateAnalyticsArt} variant="banner" />
          </div>
        )}
      </AsyncBoundary>
    </AppShell>
  );
}
