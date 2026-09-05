import { Link } from 'react-router-dom';
import { BriefcaseBusiness, ClipboardCheck, Eye, Layers3, Star, UsersRound } from 'lucide-react';
import { AppShell, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { FinanceOverview } from '../components/FinanceOverview';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatCard } from '../components/StatCard';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import {
  advisorMembersApi,
  advisorProfileApi,
  engagementsApi,
  reviewsApi,
  serviceApi,
} from '../services';
import { useResource } from '../hooks/useResource';
import advisorWorkspaceArt from '../assets/images/advisor-workspace.svg';
import clientCollaborationArt from '../assets/images/client-collaboration.svg';

export default function AdvisorDashboard() {
  const { user } = useAuth();
  const profile = useResource(() => advisorProfileApi.getMyProfile(), []);
  const services = useResource(() => serviceApi.listMyServices(), []);
  const requests = useResource(
    () =>
      engagementsApi.listEngagements({
        status: 'REQUESTED',
        perspective: 'PROVIDER',
        page: 1,
        pageSize: 5,
      }),
    [],
  );
  const clients = useResource(() => advisorMembersApi.listAdvisorClients(), []);
  const reviews = useResource(
    () => reviewsApi.listAdvisorReviews(user?.id ?? '', { page: 1, pageSize: 3 }),
    [user?.id],
  );

  return (
    <AppShell
      title="Advisor workspace"
      eyebrow="Advisor dashboard"
      actions={
        <Link className="button button-primary" to="/advisor/profile">
          Edit public profile
        </Link>
      }
    >
      <div className="dashboard-hero" style={{ marginBottom: 28 }}>
        <div>
          <p className="eyebrow">Provider workspace</p>
          <h2>Help clients turn insight into action.</h2>
          <p>
            Your private finances remain separate below. Client access is always read-only and only
            exists during an active engagement.
          </p>
          <div className="cluster">
            <Link className="button button-primary" to="/advisor/requests">
              Review requests
            </Link>
            <Link className="button button-secondary" to="/advisor/clients">
              <Eye size={17} /> Open client view
            </Link>
          </div>
        </div>
        <StaticArtwork src={advisorWorkspaceArt} variant="hero" className="hero-image-slot" eager />
      </div>

      <div className="grid grid-4">
        <AsyncBoundary
          loading={profile.loading}
          error={profile.error}
          onRetry={profile.reload}
          isEmpty={!profile.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Availability"
            value={profile.data?.isOpenForWork ? 'Open' : 'Closed'}
            supportingText={profile.data?.headline || 'Complete your public headline'}
            icon={<BriefcaseBusiness size={20} />}
            tone="brand"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={services.loading}
          error={services.error}
          onRetry={services.reload}
          isEmpty={!services.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Active services"
            value={services.data?.data.filter((item) => item.isActive).length ?? 0}
            supportingText={`${services.data?.total ?? 0} service records`}
            icon={<Layers3 size={20} />}
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={requests.loading}
          error={requests.error}
          onRetry={requests.reload}
          isEmpty={!requests.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Pending requests"
            value={requests.data?.total ?? 0}
            supportingText="Accept or reject promptly"
            icon={<ClipboardCheck size={20} />}
            tone="brand"
          />
        </AsyncBoundary>
        <AsyncBoundary
          loading={clients.loading}
          error={clients.error}
          onRetry={clients.reload}
          isEmpty={!clients.data}
          minHeight={130}
          emptyMedia={false}
        >
          <StatCard
            label="Active clients"
            value={clients.data?.total ?? 0}
            supportingText="Engagement-scoped access"
            icon={<UsersRound size={20} />}
          />
        </AsyncBoundary>
      </div>

      <section className="section">
        <SectionHeader
          title="Provider shortcuts"
          description="Everything here is advisor-only; the API is the real permission gate."
        />
        <div className="grid grid-3">
          {[
            [
              '/advisor/profile',
              'Profile & availability',
              'Shape how members find and understand your work.',
            ],
            ['/advisor/services', 'Services', 'Create one-time or recurring-priced offerings.'],
            [
              '/advisor/requests',
              'Incoming requests',
              'Accept or reject simulated-payment hire requests.',
            ],
            [
              '/advisor/clients',
              'Active clients',
              'Open read-only summaries and create recommendations.',
            ],
          ].map(([to, title, copy]) => (
            <Link key={to} to={to} className="card interactive" style={{ textDecoration: 'none' }}>
              <h3>{title}</h3>
              <p className="muted" style={{ marginBottom: 12 }}>
                {copy}
              </p>
              <StatusBadge status="ACTIVE" label="Open workspace" tone="info" />
            </Link>
          ))}
          {user && (
            <Link
              to={`/advisors/${user.id}#reviews`}
              className="card interactive"
              style={{ textDecoration: 'none' }}
            >
              <h3>Reviews received</h3>
              <p className="muted" style={{ marginBottom: 12 }}>
                Read verified member feedback on your public profile.
              </p>
              <StatusBadge
                status="ACTIVE"
                label={`${reviews.data?.total ?? 0} public reviews`}
                tone="info"
              />
            </Link>
          )}
          <StaticArtwork src={clientCollaborationArt} variant="landscape" />
        </div>
      </section>

      <section className="section" id="reviews-received">
        <SectionHeader
          title="Reviews received"
          description="Recent verified feedback from eligible member engagements."
          action={
            user ? (
              <Link className="button button-secondary" to={`/advisors/${user.id}#reviews`}>
                View public reviews
              </Link>
            ) : undefined
          }
        />
        <AsyncBoundary
          loading={reviews.loading}
          error={reviews.error}
          onRetry={reviews.reload}
          isEmpty={!reviews.data?.data.length}
          emptyTitle="No reviews received yet"
          emptyMessage="Eligible members can publish one review per engagement."
        >
          <div className="grid grid-3">
            {reviews.data?.data.map((review) => (
              <article className="card" key={review.id}>
                <div className="rating" aria-label={`${review.rating} out of 5 stars`}>
                  {Array.from({ length: review.rating }, (_, index) => (
                    <Star key={index} size={15} fill="currentColor" />
                  ))}
                </div>
                <p style={{ margin: '12px 0' }}>{review.comment || 'No written comment.'}</p>
                <small className="muted">
                  {review.member?.fullName ?? 'Verified member'} -{' '}
                  {new Date(review.createdAt).toLocaleDateString()}
                </small>
              </article>
            ))}
          </div>
        </AsyncBoundary>
      </section>

      <section className="section">
        <SectionHeader
          title="My own finances"
          description="Advisor powers never mix with your personal ledger."
        />
        <FinanceOverview includeHero={false} />
      </section>
    </AppShell>
  );
}
