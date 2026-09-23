import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Hash, Monitor, Moon, RotateCcw, Save, Sun } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { FormError } from '../components/FormFeedback';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { getApiErrorMessage, usersApi } from '../services';
import type { NumberGrouping, ThemePreference, UpdatePreferencesInput } from '../types';
import { formatMoneyAmount } from '../utils/formatMoney';
import { localeForNumberGrouping } from '../utils/numberGrouping';

const SETTINGS_TABS = [
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'numbers', label: 'Numbers', icon: Hash },
] as const;

type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

const THEME_OPTIONS = [
  {
    value: 'SYSTEM',
    label: 'Use device setting',
    description: 'Follow the light or dark appearance selected on this device.',
    icon: Monitor,
  },
  {
    value: 'LIGHT',
    label: 'Light',
    description: 'Keep FinPilot bright, regardless of the device setting.',
    icon: Sun,
  },
  {
    value: 'DARK',
    label: 'Dark',
    description: 'Use the lower-light palette throughout FinPilot.',
    icon: Moon,
  },
] as const;

const NUMBER_OPTIONS = [
  {
    value: 'INDIAN',
    label: 'Indian',
    detail: 'Lakh and crore grouping',
    example: '1,23,45,678.90',
  },
  {
    value: 'INTERNATIONAL',
    label: 'International',
    detail: 'Thousands and millions grouping',
    example: '12,345,678.90',
  },
] as const;

export default function SettingsPage() {
  const { user, updateCurrentUser } = useAuth();
  const { themePreference, numberGrouping, resolvedTheme, previewTheme, clearThemePreview } =
    usePreferences();
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [savedTheme, setSavedTheme] = useState<ThemePreference>(themePreference);
  const [savedGrouping, setSavedGrouping] = useState<NumberGrouping>(numberGrouping);
  const [draftTheme, setDraftTheme] = useState<ThemePreference>(themePreference);
  const [draftGrouping, setDraftGrouping] = useState<NumberGrouping>(numberGrouping);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isDirty = draftTheme !== savedTheme || draftGrouping !== savedGrouping;
  const previewLocale = localeForNumberGrouping(draftGrouping);
  const currency = user?.baseCurrency ?? 'INR';

  useEffect(() => clearThemePreview, [clearThemePreview]);

  function selectTab(tab: SettingsTab, focus = false) {
    setActiveTab(tab);
    if (focus) {
      const index = SETTINGS_TABS.findIndex((item) => item.id === tab);
      tabRefs.current[index]?.focus();
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % SETTINGS_TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = SETTINGS_TABS.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    selectTab(SETTINGS_TABS[nextIndex].id, true);
  }

  function selectTheme(theme: ThemePreference) {
    setDraftTheme(theme);
    previewTheme(theme);
    setError(null);
  }

  function discardChanges() {
    setDraftTheme(savedTheme);
    setDraftGrouping(savedGrouping);
    previewTheme(savedTheme);
    setError(null);
  }

  async function savePreferences() {
    if (!isDirty || saving) return;
    setSaving(true);
    setError(null);

    const input: UpdatePreferencesInput = {};
    if (draftTheme !== savedTheme) input.themePreference = draftTheme;
    if (draftGrouping !== savedGrouping) input.numberGrouping = draftGrouping;

    try {
      const updated = await usersApi.updatePreferences(input);
      updateCurrentUser({
        themePreference: updated.themePreference,
        numberGrouping: updated.numberGrouping,
      });
      setSavedTheme(updated.themePreference);
      setSavedGrouping(updated.numberGrouping);
      setDraftTheme(updated.themePreference);
      setDraftGrouping(updated.numberGrouping);
      previewTheme(updated.themePreference);
      toast.success('Settings saved.');
    } catch (saveError) {
      setError(getApiErrorMessage(saveError, 'Could not save your settings.'));
    } finally {
      setSaving(false);
    }
  }

  const examples = ['12345678.90', '987654321.07'].map((amount) => ({
    amount,
    formatted: formatMoneyAmount(amount, currency, previewLocale) ?? amount,
  }));

  return (
    <AppShell title="Settings" eyebrow="Account">
      <PageIntro>
        Personalize how FinPilot looks and how amounts are grouped. These preferences follow your
        account across devices.
      </PageIntro>

      <form
        className="settings-page"
        aria-busy={saving}
        onSubmit={(event) => {
          event.preventDefault();
          void savePreferences();
        }}
      >
        <div className="settings-tabs" role="tablist" aria-label="Settings sections">
          {SETTINGS_TABS.map(({ id, label, icon: Icon }, index) => (
            <button
              key={id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`settings-tab-${id}`}
              type="button"
              role="tab"
              className="settings-tab"
              aria-selected={activeTab === id}
              aria-controls={`settings-panel-${id}`}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => selectTab(id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={17} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <section
          id="settings-panel-appearance"
          className="card settings-panel"
          role="tabpanel"
          aria-labelledby="settings-tab-appearance"
          tabIndex={0}
          hidden={activeTab !== 'appearance'}
        >
          <div className="settings-panel-heading">
            <div>
              <h2>Appearance</h2>
              <p>Choose a theme for every screen in your FinPilot account.</p>
            </div>
            <span className="settings-current-value">
              Previewing {resolvedTheme.toLowerCase()} theme
            </span>
          </div>

          <fieldset className="settings-fieldset" disabled={saving}>
            <legend className="sr-only">Theme preference</legend>
            <div className="settings-choice-grid settings-choice-grid--three">
              {THEME_OPTIONS.map(({ value, label, description, icon: Icon }) => {
                const checked = draftTheme === value;
                return (
                  <label key={value} className={`settings-choice${checked ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="themePreference"
                      value={value}
                      checked={checked}
                      onChange={() => selectTheme(value)}
                    />
                    <span className="settings-choice-icon">
                      <Icon size={21} aria-hidden="true" />
                    </span>
                    <span className="settings-choice-copy">
                      <strong>{label}</strong>
                      <small>{description}</small>
                    </span>
                    <span className="settings-choice-check" aria-hidden="true">
                      <Check size={14} />
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <p className="settings-preview-note">
            Theme changes are previewed immediately. Save them to keep the selection after you leave
            this page.
          </p>
        </section>

        <section
          id="settings-panel-numbers"
          className="card settings-panel"
          role="tabpanel"
          aria-labelledby="settings-tab-numbers"
          tabIndex={0}
          hidden={activeTab !== 'numbers'}
        >
          <div className="settings-panel-heading">
            <div>
              <h2>Number grouping</h2>
              <p>Choose where commas appear in money inputs and displayed amounts.</p>
            </div>
          </div>

          <fieldset
            className="settings-fieldset"
            disabled={saving}
            aria-describedby="number-grouping-help"
          >
            <legend className="sr-only">Number grouping preference</legend>
            <p id="number-grouping-help" className="settings-field-help">
              Indian grouping uses lakh and crore positions. International grouping separates
              thousands, millions, and billions.
            </p>
            <div className="settings-choice-grid">
              {NUMBER_OPTIONS.map(({ value, label, detail, example }) => {
                const checked = draftGrouping === value;
                return (
                  <label
                    key={value}
                    className={`settings-choice settings-number-choice${checked ? ' is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="numberGrouping"
                      value={value}
                      checked={checked}
                      onChange={() => {
                        setDraftGrouping(value);
                        setError(null);
                      }}
                    />
                    <span className="settings-choice-copy">
                      <strong>{label}</strong>
                      <small>{detail}</small>
                      <code>{example}</code>
                    </span>
                    <span className="settings-choice-check" aria-hidden="true">
                      <Check size={14} />
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <section className="settings-number-preview" aria-labelledby="number-preview-title">
            <div>
              <span className="settings-preview-kicker">Live example</span>
              <h3 id="number-preview-title">Your {currency} amounts will look like this</h3>
            </div>
            <dl aria-live="polite">
              {examples.map(({ amount, formatted }) => (
                <div key={amount}>
                  <dt>{amount}</dt>
                  <dd>{formatted}</dd>
                </div>
              ))}
            </dl>
          </section>
        </section>

        <FormError>{error}</FormError>
        <div className="settings-savebar">
          <p role="status" aria-live="polite">
            {isDirty ? 'You have unsaved changes.' : 'Your preferences are up to date.'}
          </p>
          <div className="cluster">
            <button
              type="button"
              className="button button-secondary"
              disabled={!isDirty || saving}
              onClick={discardChanges}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Discard
            </button>
            <button type="submit" className="button button-primary" disabled={!isDirty || saving}>
              <Save size={16} aria-hidden="true" />
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </form>
    </AppShell>
  );
}
