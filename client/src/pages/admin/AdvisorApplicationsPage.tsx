import { useState } from 'react';
import { Check, ClipboardCheck, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatusBadge } from '../../components/StatusBadge';
import { advisorApplicationApi, getApiErrorMessage } from '../../services';
import type { AdvisorApplicationStatus } from '../../types';
import { useResource } from '../../hooks/useResource';
import applicationReviewArt from '../../assets/images/application-review.svg';

export default function AdvisorApplicationsPage() {
  const [status, setStatus] = useState<AdvisorApplicationStatus | ''>('PENDING');
  const applications = useResource(
    () =>
      advisorApplicationApi.listApplications({
        status: status || undefined,
        page: 1,
        pageSize: 100,
      }),
    [status],
  );
  async function decide(id: string, decision: 'APPROVED' | 'REJECTED') {
    try {
      await advisorApplicationApi.decideApplication(id, { status: decision });
      toast.success(
        decision === 'APPROVED' ? 'Advisor approved atomically.' : 'Application rejected.',
      );
      await applications.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    }
  }
  return (
    <AppShell
      title="Advisor applications"
      eyebrow="Platform operations"
      actions={
        <select
          className="select"
          value={status}
          onChange={(event) => setStatus(event.target.value as AdvisorApplicationStatus | '')}
          aria-label="Application status"
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      }
    >
      <PageIntro>
        Approval changes the member's database role and creates the one-to-one advisor profile in
        one transaction. The applicant gains access on the next request.
      </PageIntro>
      <AsyncBoundary
        loading={applications.loading}
        error={applications.error}
        onRetry={applications.reload}
        isEmpty={!applications.data?.data.length}
        emptyTitle={`No ${status ? status.toLowerCase() : ''} applications`}
        emptyMessage="The review queue is clear."
      >
        <div className="grid grid-2">
          {applications.data?.data.map((item) => (
            <article className="card" key={item.id}>
              <div className="split">
                <span className="row-icon">
                  <ClipboardCheck size={18} />
                </span>
                <StatusBadge status={item.status} />
              </div>
              <h3 style={{ margin: '15px 0 3px' }}>
                {item.applicant?.fullName ?? item.user?.fullName ?? 'Member applicant'}
              </h3>
              <p className="muted">{item.applicant?.email ?? item.user?.email}</p>
              <blockquote
                className="card"
                style={{
                  boxShadow: 'none',
                  background: 'var(--surface-2)',
                  margin: '14px 0',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {item.pitch}
              </blockquote>
              <small className="muted">Submitted {new Date(item.createdAt).toLocaleString()}</small>
              {item.status === 'PENDING' && (
                <div className="cluster" style={{ marginTop: 17 }}>
                  <button
                    className="button button-primary"
                    onClick={() => void decide(item.id, 'APPROVED')}
                  >
                    <Check size={16} /> Approve
                  </button>
                  <button
                    className="button button-danger"
                    onClick={() => void decide(item.id, 'REJECTED')}
                  >
                    <X size={16} /> Reject
                  </button>
                </div>
              )}
            </article>
          ))}
          <StaticArtwork src={applicationReviewArt} />
        </div>
      </AsyncBoundary>
    </AppShell>
  );
}
