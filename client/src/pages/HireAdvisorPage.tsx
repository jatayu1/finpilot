import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, Handshake, LockKeyhole } from 'lucide-react';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { FormError } from '../components/FormFeedback';
import { Money } from '../components/Money';
import { PortraitImage } from '../components/PortraitImage';
import { SimulatedPaymentBadge } from '../components/SimulatedPaymentBadge';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatusBadge } from '../components/StatusBadge';
import emptyStateArt from '../assets/images/empty-state.svg';
import secureCheckoutArt from '../assets/images/secure-checkout.svg';
import { useAuth } from '../context/AuthContext';
import { advisorsApi, engagementsApi, getApiErrorMessage } from '../services';
import { useResource } from '../hooks/useResource';

export default function HireAdvisorPage() {
  const { advisorId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const profile = useResource(() => advisorsApi.getPublicAdvisor(advisorId), [advisorId]);
  const engagements = useResource(
    () => engagementsApi.listEngagements({ perspective: 'CLIENT', page: 1, pageSize: 100 }),
    [advisorId],
  );
  const initial = params.get('serviceId') ?? '';
  const [selectedId, setSelectedId] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = useMemo(
    () => profile.data?.services.find((item) => item.id === selectedId && item.isActive),
    [profile.data, selectedId],
  );
  const activeServices = useMemo(
    () => profile.data?.services.filter((item) => item.isActive) ?? [],
    [profile.data],
  );
  const existingEngagement = useMemo(
    () =>
      engagements.data?.data.find(
        (item) => item.advisorId === advisorId && !['ENDED', 'REJECTED'].includes(item.status),
      ) ?? null,
    [advisorId, engagements.data],
  );
  const isSelfHire = user?.id === advisorId;
  const hireBlocked =
    Boolean(existingEngagement) || isSelfHire || profile.data?.isOpenForWork === false;

  async function hire() {
    if (hireBlocked) {
      setError('This advisor cannot be hired while the current connection is still open.');
      return;
    }
    if (!selected) {
      setError('Choose an active service.');
      return;
    }
    if (!confirmed) {
      setError('Confirm that this is a simulated payment.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await engagementsApi.createEngagement({ advisorId, serviceId: selected.id });
      navigate('/engagements', { replace: true, state: { hired: true } });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Hire advisor" eyebrow="Marketplace">
      <PageIntro>
        Choose a service and confirm the demo payment. No bank, card, or real gateway is contacted.
      </PageIntro>
      <AsyncBoundary
        loading={profile.loading || engagements.loading}
        error={profile.error || engagements.error}
        onRetry={() => {
          void profile.reload();
          void engagements.reload();
        }}
        isEmpty={!profile.data}
        emptyTitle="Advisor not found"
      >
        {profile.data && (
          <div className="grid grid-2">
            <section className="card stack">
              <div className="advisor-card">
                <PortraitImage
                  src={profile.data.avatarUrl}
                  alt={`${profile.data.fullName || 'FinPilot advisor'} portrait`}
                  fallbackLabel="Advisor portrait"
                />
                <div>
                  <h2>{profile.data.fullName || 'FinPilot advisor'}</h2>
                  <p className="muted">{profile.data.headline}</p>
                  <span className="rating">
                    ★ {profile.data.ratingAvg} ({profile.data.ratingCount})
                  </span>
                </div>
              </div>
              <hr className="divider" />
              {existingEngagement && (
                <div className="simulated-note" role="status">
                  <Handshake size={21} />
                  <div>
                    <strong>You already have an open connection with this advisor</strong>
                    <br />
                    <small>
                      End or resolve the existing engagement before sending another hire request.
                    </small>
                    <div style={{ marginTop: 8 }}>
                      <StatusBadge status={existingEngagement.status} />
                    </div>
                  </div>
                </div>
              )}
              {isSelfHire && (
                <div className="simulated-note" role="status">
                  <LockKeyhole size={21} />
                  <small>You cannot hire your own advisor profile.</small>
                </div>
              )}
              {profile.data.isOpenForWork === false && (
                <div className="simulated-note" role="status">
                  <LockKeyhole size={21} />
                  <small>This advisor is not accepting new engagements right now.</small>
                </div>
              )}
              <h3>1. Choose a service</h3>
              {activeServices.length ? (
                activeServices.map((service) => (
                  <label
                    key={service.id}
                    className="card interactive"
                    style={{
                      boxShadow: 'none',
                      display: 'grid',
                      gridTemplateColumns: 'auto 1fr auto',
                      gap: 12,
                      cursor: 'pointer',
                      borderColor: selectedId === service.id ? 'var(--primary)' : undefined,
                    }}
                  >
                    <input
                      type="radio"
                      name="service"
                      value={service.id}
                      checked={selectedId === service.id}
                      disabled={hireBlocked}
                      onChange={() => {
                        setSelectedId(service.id);
                        setError(null);
                      }}
                    />
                    <span>
                      <strong>{service.title}</strong>
                      <small className="muted" style={{ display: 'block' }}>
                        {service.description}
                      </small>
                    </span>
                    <strong>
                      <Money amount={service.amount} currency="INR" />
                    </strong>
                  </label>
                ))
              ) : (
                <div className="async-state" role="status">
                  <StaticArtwork src={emptyStateArt} variant="empty" />
                  <strong>No active services</strong>
                  <span className="muted">
                    This advisor has no service available to hire right now.
                  </span>
                </div>
              )}
            </section>
            <section className="card stack">
              <div className="split">
                <h2 style={{ margin: 0 }}>2. Demo checkout</h2>
                <SimulatedPaymentBadge />
              </div>
              <StaticArtwork src={secureCheckoutArt} />
              <div className="simulated-note">
                <CreditCard size={21} />
                <div>
                  <strong>Nothing will be charged</strong>
                  <br />
                  <small>
                    This creates exactly one <code>SIMULATED_PAID</code> database row for the
                    requested engagement.
                  </small>
                </div>
              </div>
              <div className="list">
                <div className="list-row">
                  <span className="row-icon">
                    <CheckCircle2 size={17} />
                  </span>
                  <div className="row-main">
                    <strong>Selected service</strong>
                    <small>{selected?.title ?? 'Choose a service'}</small>
                  </div>
                  <Money amount={selected?.amount} currency="INR" />
                </div>
                <div className="list-row">
                  <span className="row-icon">
                    <LockKeyhole size={17} />
                  </span>
                  <div className="row-main">
                    <strong>Access begins after acceptance</strong>
                    <small>Advisor reads stay disabled while REQUESTED</small>
                  </div>
                </div>
              </div>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={hireBlocked || !activeServices.length}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />{' '}
                I understand this is a fake, simulated payment and no real money moves.
              </label>
              <FormError>{error}</FormError>
              <button
                className="button button-primary"
                disabled={!selected || !confirmed || busy || hireBlocked || !activeServices.length}
                onClick={() => void hire()}
              >
                {busy ? 'Creating request…' : 'Confirm simulated hire'}
              </button>
            </section>
          </div>
        )}
      </AsyncBoundary>
    </AppShell>
  );
}
