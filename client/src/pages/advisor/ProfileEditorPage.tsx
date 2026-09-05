import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Eye, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { AdvisorCoverImage } from '../../components/AdvisorCoverImage';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormError, FormField } from '../../components/FormFeedback';
import { MediaEditorOverlay } from '../../components/MediaEditorOverlay';
import { PortraitImage } from '../../components/PortraitImage';
import { StatusBadge } from '../../components/StatusBadge';
import { advisorProfileApi, getApiErrorMessage } from '../../services';
import { useResource } from '../../hooks/useResource';

interface ProfileForm {
  headline: string;
  bio: string;
  expertiseTags: string;
}

const ALLOWED_COVER_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_COVER_BYTES = 5 * 1024 * 1024;

export default function ProfileEditorPage() {
  const profile = useResource(() => advisorProfileApi.getMyProfile(), []);
  const operationLockRef = useRef(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverPreviewUrlRef = useRef<string | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [removeCoverOpen, setRemoveCoverOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const operationBusy = busy || coverBusy;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileForm>();
  useEffect(() => {
    // Cover/availability responses replace profile.data. Do not let those independent changes
    // erase headline, bio, or tag edits that have not been saved yet.
    if (profile.data && !isDirty)
      reset({
        headline: profile.data.headline,
        bio: profile.data.bio,
        expertiseTags: profile.data.expertiseTags.join(', '),
      });
  }, [isDirty, profile.data, reset]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrlRef.current) URL.revokeObjectURL(coverPreviewUrlRef.current);
    };
  }, []);

  function replaceCoverPreview(file: File | null) {
    if (coverPreviewUrlRef.current) URL.revokeObjectURL(coverPreviewUrlRef.current);
    const nextUrl = file ? URL.createObjectURL(file) : null;
    coverPreviewUrlRef.current = nextUrl;
    setCoverPreviewUrl(nextUrl);
  }

  function clearCoverSelection() {
    setCoverFile(null);
    replaceCoverPreview(null);
    setCoverError(null);
    if (coverInputRef.current) coverInputRef.current.value = '';
  }

  function beginOperation() {
    if (operationLockRef.current) return false;
    operationLockRef.current = true;
    return true;
  }

  function finishOperation() {
    operationLockRef.current = false;
  }

  function selectCover(event: ChangeEvent<HTMLInputElement>) {
    if (operationLockRef.current) return;
    const selected = event.target.files?.[0] ?? null;
    setCoverError(null);

    if (!selected) return;
    if (!ALLOWED_COVER_TYPES.has(selected.type)) {
      const message = 'Choose a JPEG, PNG, or WebP image.';
      clearCoverSelection();
      setCoverError(message);
      toast.error(message);
      return;
    }
    if (selected.size > MAX_COVER_BYTES) {
      const message = 'Cover pictures must be 5 MB or smaller.';
      clearCoverSelection();
      setCoverError(message);
      toast.error(message);
      return;
    }

    setCoverFile(selected);
    replaceCoverPreview(selected);
  }

  async function uploadCover() {
    if (!coverFile || !beginOperation()) return;
    setCoverBusy(true);
    setCoverError(null);
    try {
      const updatedProfile = await advisorProfileApi.uploadCover(coverFile);
      profile.setData(updatedProfile);
      clearCoverSelection();
      toast.success('Cover picture updated.');
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not upload the cover picture.');
      setCoverError(message);
      toast.error(message);
    } finally {
      setCoverBusy(false);
      finishOperation();
    }
  }

  async function removeCover() {
    if (!beginOperation()) return;
    setCoverBusy(true);
    setCoverError(null);
    try {
      const updatedProfile = await advisorProfileApi.removeCover();
      profile.setData(updatedProfile);
      clearCoverSelection();
      setRemoveCoverOpen(false);
      toast.success('Cover picture removed.');
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not remove the cover picture.');
      setCoverError(message);
      toast.error(message);
    } finally {
      setCoverBusy(false);
      finishOperation();
    }
  }

  async function save(values: ProfileForm) {
    if (!beginOperation()) return;
    setBusy(true);
    setFormError(null);
    try {
      const updatedProfile = await advisorProfileApi.updateMyProfile({
        headline: values.headline,
        bio: values.bio,
        expertiseTags: values.expertiseTags
          .split(',')
          .map((tag) => tag.trim().toLowerCase())
          .filter(Boolean),
      });
      profile.setData(updatedProfile);
      reset({
        headline: updatedProfile.headline,
        bio: updatedProfile.bio,
        expertiseTags: updatedProfile.expertiseTags.join(', '),
      });
      toast.success('Public profile updated.');
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
      finishOperation();
    }
  }
  async function toggle() {
    if (!profile.data || !beginOperation()) return;
    setBusy(true);
    try {
      const updatedProfile = await advisorProfileApi.setAvailability(!profile.data.isOpenForWork);
      toast.success(
        profile.data.isOpenForWork ? 'Profile closed for work.' : 'Profile opened for work.',
      );
      profile.setData(updatedProfile);
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
      finishOperation();
    }
  }

  const advisorAvatarEditorClassName = [
    'media-editor',
    'media-editor--portrait',
    !profile.data?.avatarUrl ? 'media-editor--empty' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const coverEditorClassName = [
    'media-editor',
    'media-editor--cover',
    !profile.data?.coverImageUrl && !coverFile ? 'media-editor--empty' : '',
    coverFile ? 'media-editor--pending' : '',
    coverBusy ? 'media-editor--busy' : '',
  ]
    .filter(Boolean)
    .join(' ');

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
        Edit your public details and cover picture here. Your profile picture is shared with your
        account and is managed in Profile settings. Ratings come from verified engagement reviews.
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
              <form
                className="stack"
                onSubmit={(event) => {
                  void handleSubmit(save)(event);
                }}
              >
                <fieldset
                  className="stack"
                  disabled={operationBusy}
                  style={{ border: 0, margin: 0, minWidth: 0, padding: 0 }}
                >
                  <legend className="sr-only">Public profile details</legend>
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
                      disabled={operationBusy}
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
                      {...register('expertiseTags', {
                        required: 'Add at least one expertise tag.',
                      })}
                    />
                  </FormField>
                  <button className="button button-primary" disabled={operationBusy}>
                    <Save size={16} /> {busy ? 'Saving…' : 'Save profile'}
                  </button>
                </fieldset>
              </form>
            </section>
            <div className="stack">
              <section className="card stack">
                <div>
                  <h2 style={{ margin: '0 0 4px' }}>Profile picture</h2>
                  <p id="advisor-avatar-help" className="muted" style={{ margin: 0 }}>
                    Your advisor portrait uses the picture from your account settings.
                  </p>
                </div>
                <div
                  className={advisorAvatarEditorClassName}
                  role="group"
                  aria-label="Advisor profile picture"
                >
                  <PortraitImage
                    src={profile.data.avatarUrl}
                    alt={`${profile.data.fullName}'s profile picture`}
                    fallbackLabel="Advisor portrait"
                    size="editor"
                  />
                  <MediaEditorOverlay
                    kind="photo"
                    hasStoredMedia={Boolean(profile.data.avatarUrl)}
                    chooseHref="/settings"
                    helpId="advisor-avatar-help"
                  />
                </div>
              </section>

              <section
                className="card stack"
                aria-labelledby="cover-picture-title"
                aria-busy={coverBusy}
              >
                <div>
                  <h2 id="cover-picture-title" style={{ margin: '0 0 4px' }}>
                    Cover picture
                  </h2>
                  <p className="muted" style={{ margin: 0 }}>
                    This wide image appears at the top of your public advisor profile.
                  </p>
                </div>
                <div
                  className={coverEditorClassName}
                  role="group"
                  aria-label="Advisor cover picture"
                  aria-busy={coverBusy}
                >
                  <AdvisorCoverImage
                    src={coverPreviewUrl ?? profile.data.coverImageUrl}
                    alt={
                      coverPreviewUrl
                        ? 'Selected advisor cover picture preview'
                        : `${profile.data.fullName}'s cover picture`
                    }
                  />
                  <MediaEditorOverlay
                    kind="cover"
                    hasStoredMedia={Boolean(profile.data.coverImageUrl)}
                    hasDraft={Boolean(coverFile)}
                    disabled={operationBusy}
                    busy={coverBusy}
                    helpId="cover-upload-help"
                    onChoose={() => coverInputRef.current?.click()}
                    onSave={() => void uploadCover()}
                    onCancel={clearCoverSelection}
                    onRemove={() => setRemoveCoverOpen(true)}
                  />
                </div>
                <input
                  ref={coverInputRef}
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  tabIndex={-1}
                  aria-label="Choose an advisor cover picture"
                  aria-describedby={
                    coverError ? 'cover-upload-help cover-upload-error' : 'cover-upload-help'
                  }
                  disabled={operationBusy}
                  onChange={selectCover}
                />
                <small id="cover-upload-help" className="muted">
                  JPEG, PNG, or WebP · up to 5 MB. A wide image works best.
                </small>
                {coverFile && (
                  <p className="muted" role="status" style={{ margin: 0, fontSize: 12 }}>
                    Selected: {coverFile.name}
                  </p>
                )}
                {coverError && (
                  <p
                    id="cover-upload-error"
                    role="alert"
                    style={{ color: 'var(--danger)', margin: 0, fontSize: 13 }}
                  >
                    {coverError}
                  </p>
                )}
              </section>
            </div>
          </div>
        )}
      </AsyncBoundary>
      <ConfirmDialog
        open={removeCoverOpen}
        title="Remove cover picture?"
        message="Your public profile will use the FinPilot cover artwork until you upload another picture."
        confirmLabel="Remove cover"
        busy={coverBusy}
        onCancel={() => setRemoveCoverOpen(false)}
        onConfirm={removeCover}
      />
    </AppShell>
  );
}
