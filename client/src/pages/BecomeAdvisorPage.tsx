import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, RefreshCw, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { FormError, FormField } from '../components/FormFeedback';
import { StaticArtwork } from '../components/StaticArtwork';
import { StatusBadge } from '../components/StatusBadge';
import advisorApplicationArt from '../assets/images/advisor-application.svg';
import { useAuth } from '../context/AuthContext';
import { advisorApplicationApi, getApiErrorMessage } from '../services';
import { useResource } from '../hooks/useResource';

export default function BecomeAdvisorPage() {
  const { user, refreshMe } = useAuth();
  const application = useResource(() => advisorApplicationApi.getMyApplication(), []);
  const reloadApplication = application.reload;
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<{ pitch: string }>({ defaultValues: { pitch: '' } });

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void reloadApplication();
        void refreshMe();
      }
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reloadApplication, refreshMe]);

  async function apply(values: { pitch: string }) {
    setBusy(true);
    setFormError(null);
    try {
      await advisorApplicationApi.apply(values);
      toast.success('Application sent for admin review.');
      reset();
      await application.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const current = application.data;
  const alreadyAdvisor = user?.role === 'ADVISOR' || user?.hasAdvisorProfile;
  const mayApply = !alreadyAdvisor && (!current || current.status === 'REJECTED');
  return (
    <AppShell
      title="Become an advisor"
      eyebrow="Marketplace"
      actions={
        <button
          className="button button-secondary"
          onClick={() => {
            void application.reload();
            void refreshMe();
          }}
        >
          <RefreshCw size={16} /> Refresh status
        </button>
      }
    >
      <PageIntro>
        Tell the platform how you can help. An admin must approve every advisor; registration can
        never grant this role directly.
      </PageIntro>
      <div className="grid grid-2">
        <section className="card">
          <AsyncBoundary
            loading={application.loading}
            error={application.error}
            onRetry={application.reload}
            isEmpty={false}
          >
            {alreadyAdvisor ? (
              <div className="stack">
                <span className="row-icon">
                  <BriefcaseBusiness size={20} />
                </span>
                <div>
                  <StatusBadge status="APPROVED" />
                  <h2 style={{ margin: '12px 0 6px' }}>You're an approved advisor</h2>
                  <p className="muted">
                    Your database role and advisor profile are active. No re-login is needed.
                  </p>
                </div>
                <Link className="button button-primary" to="/advisor">
                  Open provider workspace
                </Link>
              </div>
            ) : current?.status === 'PENDING' ? (
              <div className="stack">
                <StatusBadge status="PENDING" />
                <div>
                  <h2>Awaiting review</h2>
                  <p className="muted">
                    Your pitch is locked while an administrator reviews it. Return to this page or
                    use Refresh status—approval appears without signing out.
                  </p>
                </div>
                <blockquote
                  className="card"
                  style={{ boxShadow: 'none', background: 'var(--surface-2)', margin: 0 }}
                >
                  {current.pitch}
                </blockquote>
              </div>
            ) : current?.status === 'APPROVED' ? (
              <div className="stack">
                <StatusBadge status="APPROVED" />
                <h2>Application approved</h2>
                <p className="muted">Refresh your identity to reveal provider tools immediately.</p>
                <button className="button button-primary" onClick={() => void refreshMe()}>
                  Refresh my access
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(apply)} className="stack">
                {current?.status === 'REJECTED' && (
                  <div
                    className="simulated-note"
                    style={{ color: 'var(--danger)', background: 'var(--danger-soft)' }}
                  >
                    <StatusBadge status="REJECTED" />
                    <span>
                      Your previous application was rejected. You may improve your pitch and apply
                      again.
                    </span>
                  </div>
                )}
                <FormError>{formError}</FormError>
                <FormField
                  label="Why would you be a helpful advisor?"
                  required
                  hint="Describe relevant experience, the people you help, and your coaching approach."
                  error={errors.pitch?.message}
                >
                  <textarea
                    className="textarea"
                    rows={9}
                    {...register('pitch', {
                      required: 'A pitch is required.',
                      minLength: {
                        value: 40,
                        message: 'Add at least 40 characters of useful detail.',
                      },
                      maxLength: { value: 2000, message: 'Use 2,000 characters or fewer.' },
                    })}
                  />
                </FormField>
                <button className="button button-primary" disabled={busy || !mayApply}>
                  <Send size={16} /> {busy ? 'Sending…' : 'Submit application'}
                </button>
              </form>
            )}
          </AsyncBoundary>
        </section>
        <div className="stack">
          <StaticArtwork src={advisorApplicationArt} />
          <section className="card">
            <h3>What approval unlocks</h3>
            <ul className="muted">
              <li>A public profile and open-for-work toggle</li>
              <li>One-time or recurring-priced services</li>
              <li>Hire requests and active client list</li>
              <li>Consent-scoped, read-only client finance views</li>
              <li>Recommendation action items</li>
            </ul>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
