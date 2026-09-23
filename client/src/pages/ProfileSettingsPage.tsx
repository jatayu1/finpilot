import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { KeyRound, Save, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FieldError, FormError, FormField } from '../components/FormFeedback';
import { MediaEditorOverlay } from '../components/MediaEditorOverlay';
import { PortraitImage } from '../components/PortraitImage';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, usersApi } from '../services';

interface ProfileForm {
  fullName: string;
  baseCurrency: string;
}
interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const ALLOWED_AVATAR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_AVATAR_MB = 3;
const MAX_AVATAR_BYTES = MAX_AVATAR_MB * 1024 * 1024;

export default function ProfileSettingsPage() {
  const { user, refreshMe } = useAuth();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarPreviewUrlRef = useRef<string | null>(null);
  const identityBusyRef = useRef(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [removeAvatarOpen, setRemoveAvatarOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const profile = useForm<ProfileForm>();
  const password = useForm<PasswordForm>();
  const identityBusy = avatarBusy || profileBusy;
  const profileIsDirty = profile.formState.isDirty;
  useEffect(() => {
    // An avatar refresh replaces the auth-user object too. Preserve any name/currency edits that
    // the person has typed but not saved yet instead of resetting the form under their hands.
    if (user && !profileIsDirty)
      profile.reset({
        fullName: user.fullName,
        baseCurrency: user.baseCurrency,
      });
  }, [profile, profileIsDirty, user]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrlRef.current) URL.revokeObjectURL(avatarPreviewUrlRef.current);
    };
  }, []);

  function replaceAvatarPreview(file: File | null) {
    if (avatarPreviewUrlRef.current) URL.revokeObjectURL(avatarPreviewUrlRef.current);
    const nextUrl = file ? URL.createObjectURL(file) : null;
    avatarPreviewUrlRef.current = nextUrl;
    setAvatarPreviewUrl(nextUrl);
  }

  function clearAvatarSelection() {
    setAvatarFile(null);
    replaceAvatarPreview(null);
    setAvatarError(null);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  }

  function beginIdentityOperation() {
    if (identityBusyRef.current) return false;
    identityBusyRef.current = true;
    return true;
  }

  function finishIdentityOperation() {
    identityBusyRef.current = false;
  }

  function selectAvatar(event: ChangeEvent<HTMLInputElement>) {
    if (identityBusyRef.current) {
      event.currentTarget.value = '';
      return;
    }
    const selected = event.target.files?.[0] ?? null;
    setAvatarError(null);

    if (!selected) return;
    if (!ALLOWED_AVATAR_TYPES.has(selected.type)) {
      clearAvatarSelection();
      setAvatarError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (selected.size > MAX_AVATAR_BYTES) {
      clearAvatarSelection();
      setAvatarError(`Profile pictures must be ${MAX_AVATAR_MB} MB or smaller.`);
      return;
    }

    setAvatarFile(selected);
    replaceAvatarPreview(selected);
  }

  async function uploadAvatar() {
    if (!avatarFile || !beginIdentityOperation()) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      await usersApi.uploadAvatar(avatarFile);
      await refreshMe();
      clearAvatarSelection();
      toast.success('Profile picture updated.');
    } catch (error) {
      setAvatarError(getApiErrorMessage(error, 'Could not upload the profile picture.'));
    } finally {
      finishIdentityOperation();
      setAvatarBusy(false);
    }
  }

  async function removeAvatar() {
    if (!beginIdentityOperation()) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      await usersApi.removeAvatar();
      await refreshMe();
      clearAvatarSelection();
      setRemoveAvatarOpen(false);
      toast.success('Profile picture removed.');
    } catch (error) {
      const message = getApiErrorMessage(error, 'Could not remove the profile picture.');
      setAvatarError(message);
      toast.error(message);
    } finally {
      finishIdentityOperation();
      setAvatarBusy(false);
    }
  }

  async function update(values: ProfileForm) {
    if (!beginIdentityOperation()) return;
    setProfileBusy(true);
    setProfileError(null);
    try {
      const updatedUser = await usersApi.updateMe({
        fullName: values.fullName,
        baseCurrency: values.baseCurrency.toUpperCase(),
      });
      await refreshMe();
      profile.reset({
        fullName: updatedUser.fullName,
        baseCurrency: updatedUser.baseCurrency ?? values.baseCurrency.toUpperCase(),
      });
      toast.success('Profile updated.');
    } catch (error) {
      setProfileError(getApiErrorMessage(error));
    } finally {
      finishIdentityOperation();
      setProfileBusy(false);
    }
  }
  async function change(values: PasswordForm) {
    if (values.newPassword !== values.confirmPassword) {
      setPasswordError('New password confirmation does not match.');
      return;
    }
    setPasswordBusy(true);
    setPasswordError(null);
    try {
      await usersApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      password.reset();
      toast.success('Password changed.');
    } catch (error) {
      setPasswordError(getApiErrorMessage(error));
    } finally {
      setPasswordBusy(false);
    }
  }

  const avatarEditorClassName = [
    'media-editor',
    'media-editor--portrait',
    !user?.avatarUrl && !avatarFile ? 'media-editor--empty' : '',
    avatarFile ? 'media-editor--pending' : '',
    avatarBusy ? 'media-editor--busy' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <AppShell title="Profile" eyebrow="Account">
      <PageIntro>
        Manage your identity, base display currency, profile picture, and password. Your role and
        status remain server-controlled.
      </PageIntro>
      <div className="grid grid-3">
        <section className="card" aria-busy={avatarBusy}>
          <div
            className={avatarEditorClassName}
            role="group"
            aria-label="Profile picture"
            aria-busy={avatarBusy}
            style={{ margin: '0 auto 17px' }}
          >
            <PortraitImage
              src={avatarPreviewUrl ?? user?.avatarUrl}
              alt={
                avatarPreviewUrl
                  ? 'Selected profile picture preview'
                  : `${user?.fullName ?? 'FinPilot user'} profile picture`
              }
              fallbackLabel="No profile picture"
              size="editor"
              fallbackChildren={
                <>
                  <span className="avatar" style={{ width: 86, height: 86, fontSize: 28 }}>
                    {user?.fullName ? (
                      user.fullName.slice(0, 1).toUpperCase()
                    ) : (
                      <UserRound size={30} />
                    )}
                  </span>
                  <small>No profile picture</small>
                </>
              }
            />
            <MediaEditorOverlay
              kind="photo"
              hasStoredMedia={Boolean(user?.avatarUrl)}
              hasDraft={Boolean(avatarFile)}
              disabled={identityBusy}
              busy={avatarBusy}
              helpId="avatar-upload-help"
              onChoose={() => avatarInputRef.current?.click()}
              onSave={() => void uploadAvatar()}
              onCancel={clearAvatarSelection}
              onRemove={() => setRemoveAvatarOpen(true)}
            />
          </div>
          <input
            ref={avatarInputRef}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            tabIndex={-1}
            aria-label="Choose a profile picture"
            aria-describedby={
              avatarError ? 'avatar-upload-help avatar-upload-error' : 'avatar-upload-help'
            }
            disabled={identityBusy}
            onChange={selectAvatar}
          />
          <small id="avatar-upload-help" className="muted">
            JPEG, PNG, or WebP · up to {MAX_AVATAR_MB} MB. A square image works best.
          </small>
          {avatarFile && (
            <p className="muted" role="status" style={{ margin: '8px 0 0', fontSize: 12 }}>
              Selected: {avatarFile.name}
            </p>
          )}
          {avatarError && (
            <div id="avatar-upload-error" style={{ marginTop: 8 }}>
              <FieldError>{avatarError}</FieldError>
            </div>
          )}
          <hr className="divider" />
          <h2>{user?.fullName}</h2>
          <p className="muted">{user?.email}</p>
          <div className="cluster">
            <StatusBadge status={user?.role ?? 'MEMBER'} tone="info" />
            <StatusBadge status={user?.status ?? 'ACTIVE'} />
          </div>
        </section>
        <section className="card" style={{ gridColumn: 'span 2' }} aria-busy={profileBusy}>
          <SectionHeader
            title="Personal details"
            description="Update your display name and the currency used throughout your account."
          />
          <form
            onSubmit={(event) => {
              void profile.handleSubmit(update)(event);
            }}
          >
            <fieldset
              className="stack"
              disabled={identityBusy}
              style={{ border: 0, margin: 0, minWidth: 0, padding: 0 }}
            >
              <legend className="sr-only">Personal details fields</legend>
              <FormError>{profileError}</FormError>
              <FormField
                label="Full name"
                required
                error={profile.formState.errors.fullName?.message}
              >
                <input
                  className="input"
                  {...profile.register('fullName', {
                    required: 'Full name is required.',
                    maxLength: { value: 120, message: 'Use 120 characters or fewer.' },
                  })}
                />
              </FormField>
              <FormField
                label="Base currency"
                hint="Currency cannot change while assets, liabilities, monthly plans, or credit facilities exist, because their values use this currency."
                required
                error={profile.formState.errors.baseCurrency?.message}
              >
                <input
                  className="input"
                  maxLength={3}
                  {...profile.register('baseCurrency', {
                    required: 'Currency is required.',
                    pattern: { value: /^[A-Za-z]{3}$/, message: 'Use a three-letter code.' },
                  })}
                />
              </FormField>
              <button className="button button-primary" disabled={identityBusy}>
                <Save size={16} /> {profileBusy ? 'Saving…' : 'Save profile'}
              </button>
            </fieldset>
          </form>
        </section>
      </div>
      <section className="card section">
        <SectionHeader
          title="Change password"
          description="The server verifies the current password and bcrypt-hashes the replacement."
        />
        <form className="form-grid" onSubmit={password.handleSubmit(change)}>
          <div className="field-wide">
            <FormError>{passwordError}</FormError>
          </div>
          <FormField
            label="Current password"
            required
            error={password.formState.errors.currentPassword?.message}
          >
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              {...password.register('currentPassword', {
                required: 'Current password is required.',
              })}
            />
          </FormField>
          <div />
          <FormField
            label="New password"
            required
            hint="At least 8 characters with uppercase, lowercase, and a digit."
            error={password.formState.errors.newPassword?.message}
          >
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              {...password.register('newPassword', {
                required: 'New password is required.',
                minLength: { value: 8, message: 'Use at least 8 characters.' },
                pattern: {
                  value: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
                  message: 'Include uppercase, lowercase, and a digit.',
                },
              })}
            />
          </FormField>
          <FormField
            label="Confirm new password"
            required
            error={password.formState.errors.confirmPassword?.message}
          >
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              {...password.register('confirmPassword', { required: 'Confirm the new password.' })}
            />
          </FormField>
          <div className="field-wide">
            <button className="button button-secondary" disabled={passwordBusy}>
              <KeyRound size={16} /> {passwordBusy ? 'Changing…' : 'Change password'}
            </button>
          </div>
        </form>
      </section>
      <ConfirmDialog
        open={removeAvatarOpen}
        title="Remove profile picture?"
        message="Your account will return to its initials placeholder. You can upload another picture at any time."
        confirmLabel="Remove photo"
        busy={avatarBusy}
        onCancel={() => setRemoveAvatarOpen(false)}
        onConfirm={removeAvatar}
      />
    </AppShell>
  );
}
