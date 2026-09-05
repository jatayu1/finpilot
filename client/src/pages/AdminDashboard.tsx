import { Link } from 'react-router-dom';
import { ChartNoAxesCombined, ClipboardCheck, Flag, ShieldCheck, UsersRound } from 'lucide-react';
import { AppShell, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { FinanceOverview } from '../components/FinanceOverview';
import { Money } from '../components/Money';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatCard } from '../components/StatCard';
import { adminApi, advisorApplicationApi, reportsApi } from '../services';
import { useResource } from '../hooks/useResource';
import adminOperationsHero from '../assets/images/admin-operations-hero.svg';
import platformOperationsArt from '../assets/images/platform-operations.svg';

export default function AdminDashboard() {
  const insights = useResource(() => adminApi.getInsights(), []);
  const applications = useResource(
    () => advisorApplicationApi.listApplications({ status: 'PENDING', page: 1, pageSize: 5 }),
    [],
  );
  const reports = useResource(
    () => reportsApi.listModerationReports({ status: 'OPEN', page: 1, pageSize: 5 }),
    [],
  );
  const users = useResource(() => adminApi.listUsers({ page: 1, pageSize: 5 }), []);

  return (
    <AppShell
      title="Platform operations"
      eyebrow="Admin dashboard"
      actions={
        <Link className="button button-primary" to="/admin/moderation">
          Open moderation queue
        </Link>
      }
    >
      <div
        className="dashboard-hero"
        style={{
          marginBottom: 28,
          background: 'linear-gradient(128deg, #27324b, #3d506f 60%, #58718f)',
        }}
      >
        <div>
          <p className="eyebrow">Privacy-bound administration</p>
          <h2>Keep FinPilot safe and trustworthy.</h2>
          <p>
            Approve providers, moderate reports, and monitor aggregate platform health. Admin access
            never includes a member's raw financial records.
          </p>
          <div className="cluster">
            <Link className="button button-primary" to="/admin/applications">
              Review applications
            </Link>
            <Link className="button button-secondary" to="/admin/insights">
              <ChartNoAxesCombined size={17} /> View insights
            </Link>
          </div>
        </div>
        <StaticArtwork src={adminOperationsHero} variant="hero" className="hero-image-slot" eager />
      </div>

      <div className="grid grid-4">
        <AsyncBoundary
          loading={applications.loading}
          error={applications.error}
          onRetry={applications.reload}
          isEmpty={!applications.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Pending applications"
            value={applications.data?.total ?? 0}
            icon={<ClipboardCheck size={20} />}
            tone="brand"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={reports.loading}
          error={reports.error}
          onRetry={reports.reload}
          isEmpty={!reports.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Open reports"
            value={insights.data?.openReports ?? reports.data?.total ?? 0}
            icon={<Flag size={20} />}
            tone="negative"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={users.loading}
          error={users.error}
          onRetry={users.reload}
          isEmpty={!users.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Platform users"
            value={users.data?.total ?? 0}
            icon={<UsersRound size={20} />}
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={insights.loading}
          error={insights.error}
          onRetry={insights.reload}
          isEmpty={!insights.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Simulated GMV"
            value={<Money amount={insights.data?.simulatedGmv} currency="INR" />}
            supportingText="Fake payments only"
            icon={<ShieldCheck size={20} />}
            tone="brand"
          />
        </AsyncBoundary>
      </div>

      <section className="section">
        <SectionHeader
          title="Operations"
          description="Aggregate and queue data only—never cross-user raw ledger data."
        />
        <div className="grid grid-3">
          {[
            [
              '/admin/applications',
              'Advisor applications',
              'Approve or reject member applications atomically.',
            ],
            [
              '/admin/moderation',
              'Moderation queue',
              'Investigate reports and optionally suspend accounts.',
            ],
            ['/admin/users', 'User management', 'Search, suspend, and reactivate user accounts.'],
            [
              '/admin/categories',
              'System categories',
              'Maintain the shared income and expense catalogue.',
            ],
            [
              '/admin/insights',
              'Aggregate insights',
              'Roles, engagements, fake GMV, reports, and ratings.',
            ],
          ].map(([to, title, copy]) => (
            <Link key={to} to={to} className="card interactive" style={{ textDecoration: 'none' }}>
              <h3>{title}</h3>
              <p className="muted" style={{ margin: 0 }}>
                {copy}
              </p>
            </Link>
          ))}
          <StaticArtwork src={platformOperationsArt} />
        </div>
      </section>

      <section className="section">
        <SectionHeader
          title="My own finances"
          description="The admin account retains normal member tools for its own records only."
        />
        <FinanceOverview includeHero={false} />
      </section>
    </AppShell>
  );
}
