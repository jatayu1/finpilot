import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PortraitImage } from '../components/PortraitImage';
import { ReviewForm } from '../components/ReviewForm';
import { SimulatedPaymentBadge } from '../components/SimulatedPaymentBadge';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatusBadge } from '../components/StatusBadge';
import collaborationArt from '../assets/images/collaboration.svg';
import { useAuth } from '../context/AuthContext';
import { engagementsApi, getApiErrorMessage } from '../services';
import type { Engagement } from '../types';
import { useResource } from '../hooks/useResource';
import { ActionItemsPanel } from './ActionItemsPanel';

export default function MyEngagementsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const engagements = useResource(
    () => engagementsApi.listEngagements({ page: 1, pageSize: 50 }),
    [],
  );
  const [ending, setEnding] = useState<Engagement | null>(null);
  const [reviewing, setReviewing] = useState<Engagement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if ((location.state as { hired?: boolean } | null)?.hired)
      toast.success('Hire request created with a simulated payment.');
  }, [location.state]);

  async function end() {
    if (!ending) return;
    setBusy(true);
    try {
      await engagementsApi.endEngagement(ending.id);
      toast.success('Engagement ended. Advisor access is now revoked.');
      setEnding(null);
      await engagements.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewed(engagementId: string) {
    // Update immediately, then reconcile with the server so the Review button cannot be reused.
    engagements.setData((current) =>
      current
        ? {
            ...current,
            data: current.data.map((item) =>
              item.id === engagementId ? { ...item, hasReview: true } : item,
            ),
          }
        : current,
    );
    await engagements.reload();
  }

  return (
    <AppShell
      title="My engagements"
      eyebrow="Marketplace"
      actions={
        <Link className="button button-primary" to="/advisors">
          Discover advisors
        </Link>
      }
    >
      <PageIntro>
        Hiring creates a REQUESTED connection and fake payment. Read-only access begins only after
        the advisor accepts and stops immediately when either participant ends it.
      </PageIntro>
      <SimulatedPaymentBadge style={{ marginBottom: 18 }} />
      <AsyncBoundary
        loading={engagements.loading}
        error={engagements.error}
        onRetry={engagements.reload}
        isEmpty={!engagements.data?.data.length}
        emptyTitle="No engagements yet"
        emptyMessage="Browse approved advisors and choose a service when you are ready."
        emptyAction={
          <Link className="button button-primary" to="/advisors">
            Find an advisor
          </Link>
        }
      >
        <div className="grid grid-2">
          {engagements.data?.data.map((item) => {
            const asAdvisor = item.advisorId === user?.id;
            const other = asAdvisor ? item.member : item.advisor;
            const reviewEligible =
              !asAdvisor && Boolean(item.startedAt) && ['ACTIVE', 'ENDED'].includes(item.status);
            const reviewable = reviewEligible && !item.hasReview;
            return (
              <article className="card interactive" key={item.id}>
                <div className="advisor-card">
                  <PortraitImage
                    src={other?.avatarUrl}
                    alt={`${other?.fullName || (asAdvisor ? 'Client' : 'Advisor')} portrait`}
                    fallbackLabel={`${asAdvisor ? 'Client' : 'Advisor'} photo`}
                  />
                  <div>
                    <div className="split">
                      <StatusBadge status={item.status} />
                      <small className="muted">{asAdvisor ? 'Provider side' : 'Client side'}</small>
                    </div>
                    <h3 style={{ margin: '12px 0 3px' }}>
                      {other?.fullName ?? (asAdvisor ? 'Client' : 'Advisor')}
                    </h3>
                    <p className="muted">{item.service?.title ?? 'Advisor service'}</p>
                  </div>
                </div>
                <hr className="divider" />
                <div className="split">
                  <small className="muted">
                    Requested {new Date(item.createdAt).toLocaleDateString()}
                  </small>
                  <div className="cluster">
                    {reviewable && (
                      <button
                        className="button button-secondary button-small"
                        onClick={() => setReviewing(item)}
                      >
                        <Star size={14} /> Review
                      </button>
                    )}
                    {reviewEligible && item.hasReview && (
                      <button
                        type="button"
                        className="button button-secondary button-small"
                        disabled
                      >
                        <Star size={14} fill="currentColor" /> Reviewed
                      </button>
                    )}
                    {['REQUESTED', 'ACTIVE'].includes(item.status) && (
                      <button
                        className="button button-danger button-small"
                        onClick={() => setEnding(item)}
                      >
                        End
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          <StaticArtwork src={collaborationArt} />
        </div>
      </AsyncBoundary>

      <ActionItemsPanel />

      <ConfirmDialog
        open={Boolean(ending)}
        title="End engagement?"
        message="This changes the engagement to ENDED. If you are the client, the advisor's next read of your finances returns 403."
        confirmLabel="End engagement"
        busy={busy}
        onCancel={() => setEnding(null)}
        onConfirm={end}
      />
      <ReviewForm
        open={Boolean(reviewing)}
        engagementId={reviewing?.id ?? ''}
        advisorName={reviewing?.advisor?.fullName}
        alreadyReviewed={reviewing?.hasReview}
        onClose={() => setReviewing(null)}
        onReviewed={handleReviewed}
      />
    </AppShell>
  );
}
