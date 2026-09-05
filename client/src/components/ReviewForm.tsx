import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Handshake, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { getApiErrorMessage, reviewsApi } from '../services';
import { FormError, FormField } from './FormFeedback';
import { Modal } from './Modal';

interface ReviewFormValues {
  rating: number;
  comment: string;
}

export interface ReviewFormProps {
  open: boolean;
  engagementId: string;
  advisorName?: string;
  alreadyReviewed?: boolean;
  onClose: () => void;
  onReviewed?: (engagementId: string) => void | Promise<void>;
}

export function ReviewForm({
  open,
  engagementId,
  advisorName,
  alreadyReviewed = false,
  onClose,
  onReviewed,
}: ReviewFormProps) {
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ReviewFormValues>({ defaultValues: { rating: 5, comment: '' } });

  function close() {
    if (busy) return;
    setFormError(null);
    reset({ rating: 5, comment: '' });
    onClose();
  }

  async function submit(values: ReviewFormValues) {
    if (!engagementId || alreadyReviewed) return;
    setBusy(true);
    setFormError(null);
    try {
      await reviewsApi.createReview({
        engagementId,
        rating: Number(values.rating),
        comment: values.comment || null,
      });
      await onReviewed?.(engagementId);
      reset({ rating: 5, comment: '' });
      toast.success('Review published and rating updated.');
      onClose();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={alreadyReviewed ? 'Review already published' : 'Review advisor'}
      description={
        advisorName
          ? `Share feedback about ${advisorName}. One review is allowed per engagement.`
          : 'One review is allowed per engagement and updates the public average rating.'
      }
      closeOnBackdrop={!busy}
    >
      {alreadyReviewed ? (
        <div className="stack">
          <div className="simulated-note">
            <Star size={19} fill="currentColor" />
            <span>This engagement has already been reviewed.</span>
          </div>
          <button type="button" className="button button-secondary" onClick={close}>
            Close
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={handleSubmit(submit)}>
          <FormError>{formError}</FormError>
          <FormField label="Rating" required error={errors.rating?.message}>
            <select
              className="select"
              disabled={busy}
              {...register('rating', {
                valueAsNumber: true,
                required: 'Choose a rating.',
                min: { value: 1, message: 'Rating must be between 1 and 5.' },
                max: { value: 5, message: 'Rating must be between 1 and 5.' },
              })}
            >
              <option value={5}>5 - Excellent</option>
              <option value={4}>4 - Good</option>
              <option value={3}>3 - Fair</option>
              <option value={2}>2 - Poor</option>
              <option value={1}>1 - Very poor</option>
            </select>
          </FormField>
          <FormField label="Comment" error={errors.comment?.message}>
            <textarea
              className="textarea"
              disabled={busy}
              {...register('comment', {
                maxLength: { value: 1000, message: 'Use 1,000 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-actions">
            <button type="button" className="button button-secondary" onClick={close}>
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              <Handshake size={16} /> {busy ? 'Publishing...' : 'Publish review'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default ReviewForm;
