import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Flag, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { FormError, FormField } from '../../components/FormFeedback';
import { Modal } from '../../components/Modal';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatusBadge } from '../../components/StatusBadge';
import { getApiErrorMessage, reportsApi } from '../../services';
import type { UserReport, UserReportStatus } from '../../types';
import { useResource } from '../../hooks/useResource';
import trustSafetyArt from '../../assets/images/trust-safety.svg';

interface ResolutionForm {
  status: Exclude<UserReportStatus, 'OPEN'>;
  adminNote: string;
  suspendUser: boolean;
}

export default function ModerationQueuePage() {
  const [filter, setFilter] = useState<UserReportStatus | ''>('OPEN');
  const reports = useResource(
    () => reportsApi.listModerationReports({ status: filter || undefined, page: 1, pageSize: 100 }),
    [filter],
  );
  const [selected, setSelected] = useState<UserReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, register, handleSubmit, reset } = useForm<ResolutionForm>({
    defaultValues: { status: 'RESOLVED', adminNote: '', suspendUser: false },
  });
  const resolutionStatus = useWatch({ control, name: 'status' });
  useEffect(() => {
    if (selected)
      reset({
        status:
          selected.status === 'OPEN'
            ? 'RESOLVED'
            : (selected.status as Exclude<UserReportStatus, 'OPEN'>),
        adminNote: '',
        suspendUser: false,
      });
  }, [selected, reset]);
  async function resolve(values: ResolutionForm) {
    if (!selected) return;
    const input = { ...values, suspendUser: values.status === 'RESOLVED' && values.suspendUser };
    setBusy(true);
    setFormError(null);
    try {
      await reportsApi.resolveUserReport(selected.id, input);
      toast.success(
        input.suspendUser ? 'Report updated and account suspended.' : 'Report status updated.',
      );
      setSelected(null);
      await reports.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="Moderation queue"
      eyebrow="Platform operations"
      actions={
        <select
          className="select"
          value={filter}
          onChange={(event) => setFilter(event.target.value as UserReportStatus | '')}
          aria-label="Report status"
        >
          <option value="">All reports</option>
          <option value="OPEN">Open</option>
          <option value="INVESTIGATING">Investigating</option>
          <option value="RESOLVED">Resolved</option>
          <option value="DISMISSED">Dismissed</option>
        </select>
      }
    >
      <PageIntro>
        Reports surface conduct information intentionally submitted by users. They do not grant an
        admin access to anyone's private ledger.
      </PageIntro>
      <AsyncBoundary
        loading={reports.loading}
        error={reports.error}
        onRetry={reports.reload}
        isEmpty={!reports.data?.data.length}
        emptyTitle="Moderation queue is clear"
        emptyMessage="No reports match this status."
      >
        <div className="grid grid-2">
          {reports.data?.data.map((report) => (
            <article className="card" key={report.id}>
              <div className="split">
                <span className="row-icon">
                  <Flag size={18} />
                </span>
                <StatusBadge status={report.status} />
              </div>
              <h3 style={{ margin: '15px 0 4px' }}>
                {report.reason.toLowerCase().replace('_', ' ')}
              </h3>
              <p>{report.description}</p>
              <div className="card" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
                <small className="muted">Reporter</small>
                <strong style={{ display: 'block' }}>
                  {report.reporter?.fullName ?? report.reporterId.slice(0, 8)}
                </strong>
                <small className="muted">Reported user</small>
                <strong style={{ display: 'block' }}>
                  {report.reportedUser?.fullName ?? report.reportedUserId.slice(0, 8)}
                </strong>
              </div>
              <div className="split" style={{ marginTop: 15 }}>
                <small className="muted">{new Date(report.createdAt).toLocaleString()}</small>
                <button
                  className="button button-primary button-small"
                  onClick={() => {
                    setSelected(report);
                    setFormError(null);
                  }}
                >
                  Handle report
                </button>
              </div>
            </article>
          ))}
          <StaticArtwork src={trustSafetyArt} />
        </div>
      </AsyncBoundary>
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Handle report"
        description="A suspension takes effect on the user's very next authenticated request."
      >
        <form className="stack" onSubmit={handleSubmit(resolve)}>
          <FormError>{formError}</FormError>
          <FormField label="Status" required>
            <select className="select" {...register('status')}>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
          </FormField>
          <FormField
            label="Internal admin note"
            hint="Stored with the moderation decision; never exposed as ledger data."
          >
            <textarea className="textarea" {...register('adminNote', { maxLength: 2000 })} />
          </FormField>
          <label className="checkbox-field">
            <input
              type="checkbox"
              disabled={resolutionStatus !== 'RESOLVED'}
              {...register('suspendUser')}
            />
            <ShieldAlert size={17} /> Suspend the reported account as part of this decision
          </label>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setSelected(null)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save decision'}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
