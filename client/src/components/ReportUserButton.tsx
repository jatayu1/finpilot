import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Flag } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, reportsApi } from '../services';
import type { UserReportReason } from '../types';
import { FormError, FormField } from './FormFeedback';
import { Modal } from './Modal';

interface ReportFormValues {
  reason: UserReportReason;
  description: string;
}

export interface ReportUserButtonProps {
  reportedUserId: string;
  reportedUserName?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
}

/** Reusable profile action; the API rejects self-reports and revalidates the target user. */
export function ReportUserButton({
  reportedUserId,
  reportedUserName,
  label = 'Report user',
  className = 'button button-secondary',
  disabled = false,
}: ReportUserButtonProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReportFormValues>({ defaultValues: { reason: 'OTHER', description: '' } });

  if (!reportedUserId || user?.id === reportedUserId) return null;

  function close() {
    if (busy) return;
    setFormError(null);
    setOpen(false);
  }

  async function submit(values: ReportFormValues) {
    setBusy(true);
    setFormError(null);
    try {
      await reportsApi.createUserReport({ reportedUserId, ...values });
      toast.success('Report submitted to the moderation queue.');
      reset();
      setOpen(false);
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => {
          setFormError(null);
          setOpen(true);
        }}
      >
        <Flag size={16} /> {label}
      </button>
      <Modal
        open={open}
        onClose={close}
        title={reportedUserName ? `Report ${reportedUserName}` : 'Report this user'}
        description="Reports go to admins. Do not include private financial information."
        closeOnBackdrop={!busy}
      >
        <form className="stack" onSubmit={handleSubmit(submit)}>
          <FormError>{formError}</FormError>
          <FormField label="Reason" required>
            <select className="select" disabled={busy} {...register('reason')}>
              <option value="SPAM">Spam</option>
              <option value="ABUSE">Abuse</option>
              <option value="FRAUD">Fraud</option>
              <option value="INAPPROPRIATE">Inappropriate conduct</option>
              <option value="OTHER">Other</option>
            </select>
          </FormField>
          <FormField label="Description" required error={errors.description?.message}>
            <textarea
              className="textarea"
              disabled={busy}
              {...register('description', {
                required: 'Please explain the report.',
                minLength: { value: 15, message: 'Add at least 15 characters.' },
                maxLength: { value: 1500, message: 'Use 1,500 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-actions">
            <button type="button" className="button button-secondary" onClick={close}>
              Cancel
            </button>
            <button className="button button-danger" disabled={busy}>
              {busy ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export default ReportUserButton;
