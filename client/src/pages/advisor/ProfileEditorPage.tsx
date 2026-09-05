import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Eye, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { FormError, FormField } from '../../components/FormFeedback';
import { PortraitImage } from '../../components/PortraitImage';
import { StaticArtwork } from '../../components/StaticArtwork';
import { StatusBadge } from '../../components/StatusBadge';
import { advisorProfileApi, getApiErrorMessage } from '../../services';
import { useResource } from '../../hooks/useResource';
import advisorCoverArt from '../../assets/images/advisor-cover.svg';

interface ProfileForm {
  headline: string;
  bio: string;
  expertiseTags: string;
}

export default function ProfileEditorPage() {
  const profile = useResource(() => advisorProfileApi.getMyProfile(), []);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProfileForm>();
  useEffect(() => {
    if (profile.data)
      reset({
        headline: profile.data.headline,
        bio: profile.data.bio,
        expertiseTags: profile.data.expertiseTags.join(', '),
      });
  }, [profile.data, reset]);
  async function save(values: ProfileForm) {
    setBusy(true);
    setFormError(null);
    try {
      await advisorProfileApi.updateMyProfile({
        headline: values.headline,
        bio: values.bio,
        expertiseTags: values.expertiseTags
          .split(',')
          .map((tag) => tag.trim().toLowerCase())
          .filter(Boolean),
      });
      toast.success('Public profile updated.');
      await profile.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function toggle() {
    if (!profile.data) return;
    setBusy(true);
    try {
      await advisorProfileApi.setAvailability(!profile.data.isOpenForWork);
      toast.success(
        profile.data.isOpenForWork ? 'Profile closed for work.' : 'Profile opened for work.',
      );
      await profile.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="Public profile"
      eyebrow="Provider area"
      actions={
        profile.data && (
          <Link className="button button-secondary" to={`/advisors/${profile.data.userId}`}>
            <Eye size={16} /> Preview
          </Link>
        )
      }
    >
      <PageIntro>
        Only headline, bio, expertise, and availability are editable here. Ratings are maintained
        from verified engagement reviews.
      </PageIntro>
      <AsyncBoundary
        loading={profile.loading}
        error={profile.error}
        onRetry={profile.reload}
        isEmpty={!profile.data}
        emptyTitle="Advisor profile missing"
      >
        {profile.data && (
          <div className="grid grid-2">
            <section className="card">
              <form className="stack" onSubmit={handleSubmit(save)}>
                <div className="split">
                  <div>
                    <h2 style={{ marginBottom: 4 }}>Profile details</h2>
                    <StatusBadge
                      status={profile.data.isOpenForWork ? 'ACTIVE' : 'ENDED'}
                      label={profile.data.isOpenForWork ? 'Open for work' : 'Closed for work'}
                    />
                  </div>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => void toggle()}
                  >
                    {profile.data.isOpenForWork ? 'Close availability' : 'Open availability'}
                  </button>
                </div>
                <FormError>{formError}</FormError>
                <FormField label="Headline" required error={errors.headline?.message}>
                  <input
                    className="input"
                    {...register('headline', {
                      required: 'Headline is required.',
                      maxLength: { value: 140, message: 'Use 140 characters or fewer.' },
                    })}
                  />
                </FormField>
                <FormField label="Bio" required error={errors.bio?.message}>
                  <textarea
                    className="textarea"
                    rows={8}
                    {...register('bio', {
                      required: 'Bio is required.',
                      maxLength: { value: 3000, message: 'Use 3,000 characters or fewer.' },
                    })}
                  />
                </FormField>
                <FormField
                  label="Expertise tags"
                  required
                  hint="Comma-separated, for example: budgeting, debt, freelance"
                  error={errors.expertiseTags?.message}
                >
                  <input
                    className="input"
                    {...register('expertiseTags', { required: 'Add at least one expertise tag.' })}
                  />
                </FormField>
                <button className="button button-primary" disabled={busy}>
                  <Save size={16} /> {busy ? 'Saving…' : 'Save profile'}
                </button>
              </form>
            </section>
            <div className="stack">
              <PortraitImage
                src={profile.data.avatarUrl}
                alt={`${profile.data.fullName}'s profile`}
                fallbackLabel="Advisor portrait"
                size="editor"
              />
              <StaticArtwork src={advisorCoverArt} variant="cover" />
            </div>
          </div>
        )}
      </AsyncBoundary>
    </AppShell>
  );
}
