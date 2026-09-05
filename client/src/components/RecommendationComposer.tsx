import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { LockKeyhole, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { getApiErrorMessage, recommendationsApi } from '../services';
import type { RecommendationTopic } from '../types';
import { FormError, FormField } from './FormFeedback';

interface RecommendationFormValues {
  title: string;
  body: string;
  topic: RecommendationTopic;
}

export interface RecommendationComposerProps {
  engagementId: string;
  isActive: boolean;
  evidenceLoading?: boolean;
  evidenceError?: unknown;
  onCreated?: () => void | Promise<void>;
}

/**
 * Advisor-only composer. `isActive` must come from a freshly fetched Engagement record; the API
 * repeats the same ACTIVE-engagement check and remains the permission boundary.
 */
export function RecommendationComposer({
  engagementId,
  isActive,
  evidenceLoading = false,
  evidenceError,
  onCreated,
}: RecommendationComposerProps) {
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RecommendationFormValues>({
    defaultValues: { title: '', body: '', topic: 'OTHER' },
  });
  const enabled = Boolean(engagementId) && isActive && !evidenceLoading && !evidenceError;

  async function compose(values: RecommendationFormValues) {
    if (!enabled) return;
    setBusy(true);
    setFormError(null);
    try {
      await recommendationsApi.createRecommendation({ engagementId, ...values });
      reset();
      await onCreated?.();
      toast.success('Recommendation sent to the member.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit(compose)}>
      <FormError>
        {formError ?? (evidenceError ? getApiErrorMessage(evidenceError) : null)}
      </FormError>
      {!enabled && !evidenceError && (
        <div className="simulated-note" role="status">
          <LockKeyhole size={19} />
          <small>
            {evidenceLoading
              ? 'Verifying the engagement status...'
              : 'Recommendations are enabled only after an explicit ACTIVE engagement check.'}
          </small>
        </div>
      )}
      <FormField label="Title" required error={errors.title?.message}>
        <input
          className="input"
          disabled={!enabled || busy}
          {...register('title', {
            required: 'Title is required.',
            maxLength: { value: 120, message: 'Use 120 characters or fewer.' },
          })}
        />
      </FormField>
      <div className="form-grid">
        <FormField label="Topic" required>
          <select className="select" disabled={!enabled || busy} {...register('topic')}>
            <option value="SPENDING">Spending</option>
            <option value="SAVING">Saving</option>
            <option value="BUDGET">Budget</option>
            <option value="GOAL">Goal</option>
            <option value="DEBT">Debt</option>
            <option value="OTHER">Other</option>
          </select>
        </FormField>
        <div />
      </div>
      <FormField label="Action details" required error={errors.body?.message}>
        <textarea
          className="textarea"
          disabled={!enabled || busy}
          {...register('body', {
            required: 'Details are required.',
            maxLength: { value: 2000, message: 'Use 2,000 characters or fewer.' },
          })}
        />
      </FormField>
      <button className="button button-primary" disabled={!enabled || busy}>
        <Send size={16} /> {busy ? 'Sending...' : 'Send action item'}
      </button>
    </form>
  );
}

export default RecommendationComposer;
