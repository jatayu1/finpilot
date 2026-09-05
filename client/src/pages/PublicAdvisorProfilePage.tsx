import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, Star } from 'lucide-react';
import { AdvisorCoverImage } from '../components/AdvisorCoverImage';
import { AppShell } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { Money } from '../components/Money';
import { PortraitImage } from '../components/PortraitImage';
import { ReportUserButton } from '../components/ReportUserButton';
import { SimulatedPaymentBadge } from '../components/SimulatedPaymentBadge';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatusBadge } from '../components/StatusBadge';
import emptyStateArt from '../assets/images/empty-state.svg';
import { useAuth } from '../context/AuthContext';
import { advisorsApi, reviewsApi } from '../services';
import { useResource } from '../hooks/useResource';

export default function PublicAdvisorProfilePage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const isOwnProfile = user?.id === id;
  const profile = useResource(() => advisorsApi.getPublicAdvisor(id), [id]);
  const reviews = useResource(
    () => reviewsApi.listAdvisorReviews(id, { page: 1, pageSize: 10 }),
    [id],
  );
  const activeServices = profile.data?.services.filter((service) => service.isActive) ?? [];

  return (
    <AppShell
      title="Advisor profile"
      eyebrow="Marketplace"
      actions={
        <ReportUserButton
          reportedUserId={id}
          reportedUserName={profile.data?.fullName || 'this advisor'}
        />
      }
    >
      <AsyncBoundary
        loading={profile.loading}
        error={profile.error}
        onRetry={profile.reload}
        isEmpty={!profile.data}
        emptyTitle="Advisor not found"
      >
        {profile.data && (
          <div className="stack">
            <AdvisorCoverImage
              src={profile.data.coverImageUrl}
              alt={`${profile.data.fullName || 'FinPilot advisor'} cover picture`}
              eager
            />
            <section className="card profile-header-card">
              <PortraitImage
                src={profile.data.avatarUrl}
                alt={`${profile.data.fullName || 'FinPilot advisor'} portrait`}
                fallbackLabel="Advisor portrait"
                size="profile"
                className="profile-avatar"
              />
              <div>
                <div className="cluster">
                  <StatusBadge
                    status={profile.data.isOpenForWork ? 'ACTIVE' : 'ENDED'}
                    label={profile.data.isOpenForWork ? 'Open for work' : 'Not accepting work'}
                  />
                  <span className="rating">
                    <Star size={16} fill="currentColor" /> {profile.data.ratingAvg} (
                    {profile.data.ratingCount} reviews)
                  </span>
                </div>
                <h2 style={{ margin: '11px 0 3px' }}>
                  {profile.data.fullName || 'FinPilot advisor'}
                </h2>
                <p className="muted" style={{ margin: 0 }}>
                  {profile.data.headline}
                </p>
              </div>
              {profile.data.isOpenForWork && !isOwnProfile && (
                <Link className="button button-primary" to={`/advisors/${id}/hire`}>
                  Hire this advisor
                </Link>
              )}
            </section>
            <div className="grid grid-3">
              <section className="card" style={{ gridColumn: 'span 2' }}>
                <h2>About</h2>
                <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>
                  {profile.data.bio || 'This advisor has not added a bio yet.'}
                </p>
                <div className="tag-list">
                  {profile.data.expertiseTags.map((tag) => (
                    <span className="tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              </section>
              <section className="card">
                <ShieldCheck size={24} color="var(--primary)" />
                <h3 style={{ marginTop: 14 }}>Consent-first access</h3>
                <p className="muted" style={{ margin: 0 }}>
                  An accepted engagement grants read-only access. Ending it removes access on the
                  next request.
                </p>
              </section>
            </div>
            <section className="section" id="services">
              <div className="section-header">
                <div>
                  <h2>Services</h2>
                  <p>Pick one service during the simulated hire flow.</p>
                </div>
                <SimulatedPaymentBadge />
              </div>
              {activeServices.length ? (
                <div className="grid grid-3">
                  {activeServices.map((service) => (
                    <article className="card" key={service.id}>
                      <StatusBadge status="ACTIVE" label={service.pricingType.replace('_', ' ')} />
                      <h3 style={{ margin: '14px 0 5px' }}>{service.title}</h3>
                      <p className="muted">{service.description}</p>
                      <h2>
                        <Money amount={service.amount} currency="INR" />
                        {service.pricingType === 'RECURRING' && (
                          <small className="muted"> / {service.interval?.toLowerCase()}</small>
                        )}
                      </h2>
                      <Link
                        className="button button-secondary"
                        to={`/advisors/${id}/hire?serviceId=${service.id}`}
                      >
                        Choose service
                      </Link>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="async-state" role="status">
                  <StaticArtwork src={emptyStateArt} variant="empty" />
                  <strong>No active services</strong>
                  <span className="muted">
                    This advisor is not offering a service that can be hired right now.
                  </span>
                </div>
              )}
            </section>
            <section className="section" id="reviews">
              <div className="section-header">
                <div>
                  <h2>Member reviews</h2>
                  <p>One review per eligible engagement.</p>
                </div>
              </div>
              <AsyncBoundary
                loading={reviews.loading}
                error={reviews.error}
                onRetry={reviews.reload}
                isEmpty={!reviews.data?.data.length}
                emptyTitle="No reviews yet"
                emptyMessage="Completed engagements will build this advisor's public reputation."
              >
                <div className="grid grid-2">
                  {reviews.data?.data.map((review) => (
                    <article className="card" key={review.id}>
                      <div className="rating">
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
          </div>
        )}
      </AsyncBoundary>
    </AppShell>
  );
}
