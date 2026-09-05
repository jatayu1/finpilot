import { Check, ClipboardCheck, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { PortraitImage } from '../../components/PortraitImage';
import { StaticArtwork } from '../../components/StaticArtwork';
import { Money } from '../../components/Money';
import { SimulatedPaymentBadge } from '../../components/SimulatedPaymentBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { engagementsApi, getApiErrorMessage } from '../../services';
import { useResource } from '../../hooks/useResource';
import requestQueueArt from '../../assets/images/request-queue.svg';

export default function AdvisorRequestsPage() {
  const requests = useResource(
    () =>
      engagementsApi.listEngagements({
        status: 'REQUESTED',
        perspective: 'PROVIDER',
        page: 1,
        pageSize: 100,
      }),
    [],
  );
  async function decide(id: string, decision: 'accept' | 'reject') {
    try {
      if (decision === 'accept') await engagementsApi.acceptEngagement(id);
      else await engagementsApi.rejectEngagement(id);
      toast.success(
        decision === 'accept'
          ? 'Engagement accepted; read-only access is active.'
          : 'Request rejected; simulated payment refunded.',
      );
      await requests.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  }
  return (
    <AppShell title="Hire requests" eyebrow="Provider area" actions={<SimulatedPaymentBadge />}>
      <PageIntro>
        Accepting turns the engagement ACTIVE and enables read-only finance views. Rejecting marks
        the fake payment REFUNDED_SIM.
      </PageIntro>
      <AsyncBoundary
        loading={requests.loading}
        error={requests.error}
        onRetry={requests.reload}
        isEmpty={!requests.data?.data.length}
        emptyTitle="No incoming requests"
        emptyMessage="New member requests will appear here."
      >
        <div className="grid grid-2">
          {requests.data?.data.map((item) => (
            <article className="card" key={item.id}>
              <div className="advisor-card">
                <PortraitImage
                  src={item.member?.avatarUrl}
                  alt={`${item.member?.fullName ?? 'FinPilot member'}'s profile`}
                  fallbackLabel="Member photo"
                />
                <div>
                  <div className="split">
                    <StatusBadge status={item.status} />
                    <span className="row-icon">
                      <ClipboardCheck size={17} />
                    </span>
                  </div>
                  <h3 style={{ margin: '12px 0 3px' }}>
                    {item.member?.fullName ?? 'FinPilot member'}
                  </h3>
                  <p className="muted">{item.service?.title ?? 'Advisor service'}</p>
                  {item.service && (
                    <strong>
                      <Money amount={item.service.amount} currency="INR" />
                    </strong>
                  )}
                </div>
              </div>
              <hr className="divider" />
              <div className="cluster">
                <button
                  className="button button-primary"
                  onClick={() => void decide(item.id, 'accept')}
                >
                  <Check size={16} /> Accept
                </button>
                <button
                  className="button button-danger"
                  onClick={() => void decide(item.id, 'reject')}
                >
                  <X size={16} /> Reject & refund simulation
                </button>
              </div>
            </article>
          ))}
          <StaticArtwork src={requestQueueArt} variant="landscape" />
        </div>
      </AsyncBoundary>
    </AppShell>
  );
}
