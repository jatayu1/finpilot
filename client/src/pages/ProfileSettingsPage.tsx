import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { KeyRound, Save, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { FormError, FormField } from '../components/FormFeedback';
import { PortraitImage } from '../components/PortraitImage';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, usersApi } from '../services';

interface ProfileForm {
  fullName: string;
  avatarUrl: string;
  baseCurrency: string;
}
interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export default function ProfileSettingsPage() {
  const { user, refreshMe } = useAuth();
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const profile = useForm<ProfileForm>();
  const password = useForm<PasswordForm>();
  useEffect(() => {
    if (user)
      profile.reset({
        fullName: user.fullName,
        avatarUrl: user.avatarUrl ?? '',
        baseCurrency: user.baseCurrency,
      });
  }, [profile, user]);
  async function update(values: ProfileForm) {
    setProfileBusy(true);
    setProfileError(null);
    try {
      await usersApi.updateMe({
        fullName: values.fullName,
        avatarUrl: values.avatarUrl || null,
        baseCurrency: values.baseCurrency.toUpperCase(),
      });
      await refreshMe();
      toast.success('Profile settings updated.');
    } catch (error) {
      setProfileError(getApiErrorMessage(error));
    } finally {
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
  return (
    <AppShell title="Profile settings" eyebrow="Account">
      <PageIntro>
        Manage your public identity, base display currency, and password. Your role and status
        remain server-controlled.
      </PageIntro>
      <div className="grid grid-3">
        <section className="card">
          <PortraitImage
            src={user?.avatarUrl}
            alt={`${user?.fullName ?? 'FinPilot user'} portrait`}
            fallbackLabel="Profile photo placeholder"
            size="panel"
            style={{ marginBottom: 17 }}
            fallbackChildren={
              <>
                <span className="avatar" style={{ width: 86, height: 86, fontSize: 28 }}>
                  {user?.fullName ? (
                    user.fullName.slice(0, 1).toUpperCase()
                  ) : (
                    <UserRound size={30} />
                  )}
                </span>
                <small>Avatar preview space</small>
              </>
            }
          />
          <h2>{user?.fullName}</h2>
          <p className="muted">{user?.email}</p>
          <div className="cluster">
            <StatusBadge status={user?.role ?? 'MEMBER'} tone="info" />
            <StatusBadge status={user?.status ?? 'ACTIVE'} />
          </div>
        </section>
        <section className="card" style={{ gridColumn: 'span 2' }}>
          <SectionHeader
            title="Personal details"
            description="Avatar URL is optional; the reserved image space remains when empty."
          />
          <form className="stack" onSubmit={profile.handleSubmit(update)}>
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
            <div className="form-grid">
              <FormField
                label="Base currency"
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
              <FormField
                label="Avatar URL"
                hint="Optional http(s) image URL; local upload can replace this seam later."
              >
                <input className="input" type="url" {...profile.register('avatarUrl')} />
              </FormField>
            </div>
            <button className="button button-primary" disabled={profileBusy}>
              <Save size={16} /> {profileBusy ? 'Saving…' : 'Save profile'}
            </button>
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
    </AppShell>
  );
}
