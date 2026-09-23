import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronDown,
  CreditCard,
  Info,
  Link2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  Unlink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { CategoryCombobox } from '../components/CategoryCombobox';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import {
  LiabilityPaymentModal,
  type LiabilityPaymentTarget,
} from '../components/LiabilityPaymentModal';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import { SearchableSelect } from '../components/SearchableSelect';
import { useAuth } from '../context/AuthContext';
import { useCategoryOptions } from '../hooks/useCategoryOptions';
import { useResource } from '../hooks/useResource';
import { creditFacilitiesApi, getApiErrorMessage, portfolioApi, walletsApi } from '../services';
import type {
  CorrectCreditUsageInput,
  CreateCreditFacilityInput,
  CreateCreditUsageInput,
  CreateLiabilityPaymentInput,
  CreditFacility,
  CreditFacilityKind,
  CreditFacilityStatus,
  Liability,
  Wallet,
} from '../types';
import { fromMinorUnits, toMinorUnits } from '../utils/liabilityPayment';
import styles from './CreditFacilitiesPage.module.css';

const kindOptions: Array<{ value: CreditFacilityKind; label: string }> = [
  { value: 'CREDIT_CARD', label: 'Credit card' },
  { value: 'PAY_LATER', label: 'Pay later / BNPL' },
  { value: 'CREDIT_LINE', label: 'Credit line' },
  { value: 'OTHER', label: 'Other credit' },
];
const statusOptions: Array<{ value: CreditFacilityStatus; label: string }> = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'FROZEN', label: 'Frozen — no new usage' },
  { value: 'CLOSED', label: 'Closed — archived' },
];

function today() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(new Date())
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function units(value: string) {
  return toMinorUnits(value) ?? 0n;
}
function validateMoney(value: string, allowZero = false) {
  const parsed = toMinorUnits(value);
  return (
    /^\d{1,12}(?:\.\d{1,2})?$/.test(value) &&
    parsed !== null &&
    (allowZero ? parsed >= 0n : parsed > 0n)
  );
}

type UsageForm = {
  name: string;
  amount: string;
  asOf: string;
  note: string;
  withEmi: boolean;
  monthlyPayment: string;
  monthlyPaymentDueDay: string;
  startMonth: string;
  defaultWalletId: string;
  categoryId: string;
  allowOverLimit: boolean;
};

function emptyUsage(name = ''): UsageForm {
  return {
    name,
    amount: '',
    asOf: today(),
    note: '',
    withEmi: false,
    monthlyPayment: '',
    monthlyPaymentDueDay: '1',
    startMonth: today().slice(0, 7),
    defaultWalletId: '',
    categoryId: '',
    allowOverLimit: false,
  };
}

function usageInput(form: UsageForm): CreateCreditUsageInput {
  if (!form.name.trim()) throw new Error('Give this borrowing a name.');
  if (!validateMoney(form.amount))
    throw new Error('Enter a positive used amount with at most two decimals.');
  if (form.withEmi && !validateMoney(form.monthlyPayment))
    throw new Error('Enter a positive monthly EMI amount.');
  return {
    name: form.name.trim(),
    amount: form.amount,
    asOf: form.asOf,
    note: form.note.trim() || null,
    allowOverLimit: form.allowOverLimit,
    ...(form.withEmi
      ? {
          monthlyPayment: form.monthlyPayment,
          monthlyPaymentDueDay: Number(form.monthlyPaymentDueDay),
          startMonth: form.startMonth,
          ...(form.defaultWalletId ? { defaultWalletId: form.defaultWalletId } : {}),
          ...(form.categoryId ? { categoryId: form.categoryId } : {}),
        }
      : {}),
  };
}

function Notice({ children, warning = false }: { children: ReactNode; warning?: boolean }) {
  return (
    <div className={`${styles.notice}${warning ? ` ${styles.warning}` : ''}`} role="note">
      <Info size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

function SubmitActions({
  busy,
  onClose,
  label,
  submitDisabled = false,
}: {
  busy: boolean;
  onClose: () => void;
  label: string;
  submitDisabled?: boolean;
}) {
  return (
    <div className="form-actions">
      <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>
        Cancel
      </button>
      <button className="button button-primary" type="submit" disabled={busy || submitDisabled}>
        {busy ? 'Saving…' : label}
      </button>
    </div>
  );
}

function UsageFields({
  value,
  onChange,
  available,
  wallets,
  currency,
  opening = false,
}: {
  value: UsageForm;
  onChange: (value: UsageForm) => void;
  available: string;
  wallets: Wallet[];
  currency: string;
  opening?: boolean;
}) {
  const categories = useCategoryOptions();
  const update = <K extends keyof UsageForm>(key: K, next: UsageForm[K]) =>
    onChange({ ...value, [key]: next });
  const exceeds = units(value.amount) > units(available);
  return (
    <div className="stack">
      <div className="form-grid">
        <FormField
          label={opening ? 'Opening borrowing name' : 'Borrowing name'}
          htmlFor="credit-usage-name"
          required
        >
          <input
            id="credit-usage-name"
            className="input"
            required
            maxLength={100}
            value={value.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Laptop purchase or existing card balance"
          />
        </FormField>
        <FormField
          label={opening ? 'Already used' : 'New usage amount'}
          htmlFor="credit-usage-amount"
          required
        >
          <MoneyInput
            id="credit-usage-amount"
            required
            value={value.amount}
            onChange={(next) => update('amount', next)}
            placeholder="0.00"
          />
        </FormField>
        <FormField label="Balance as of" htmlFor="credit-usage-date" required>
          <input
            id="credit-usage-date"
            className="input"
            type="date"
            required
            max={today()}
            value={value.asOf}
            onChange={(event) => update('asOf', event.target.value)}
          />
        </FormField>
        <FormField label="Note (optional)" htmlFor="credit-usage-note">
          <input
            id="credit-usage-note"
            className="input"
            maxLength={1000}
            value={value.note}
            onChange={(event) => update('note', event.target.value)}
            placeholder="What was this credit used for?"
          />
        </FormField>
      </div>
      {exceeds && (
        <Notice warning>
          This exceeds the tracked unused limit of <Money amount={available} currency={currency} />.
          Check the lender's statement before continuing.
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={value.allowOverLimit}
              onChange={(event) => update('allowOverLimit', event.target.checked)}
            />
            I confirm this real borrowing exceeds the limit.
          </label>
        </Notice>
      )}
      <label className={styles.checkbox}>
        <input
          type="checkbox"
          checked={value.withEmi}
          onChange={(event) => update('withEmi', event.target.checked)}
        />
        Create a monthly EMI plan for this borrowing
      </label>
      {value.withEmi && (
        <section className={styles.formSection} aria-label="Optional EMI plan">
          <div className="form-grid">
            <FormField label="Monthly EMI amount" htmlFor="credit-emi-amount" required>
              <MoneyInput
                id="credit-emi-amount"
                required
                value={value.monthlyPayment}
                onChange={(next) => update('monthlyPayment', next)}
                placeholder="0.00"
              />
            </FormField>
            <FormField label="Payment due day" htmlFor="credit-emi-day" required>
              <input
                id="credit-emi-day"
                className="input"
                type="number"
                min="1"
                max="31"
                step="1"
                required
                value={value.monthlyPaymentDueDay}
                onChange={(event) => update('monthlyPaymentDueDay', event.target.value)}
              />
            </FormField>
            <FormField label="Starts" htmlFor="credit-emi-start" required>
              <input
                id="credit-emi-start"
                className="input"
                type="month"
                required
                value={value.startMonth}
                onChange={(event) => update('startMonth', event.target.value)}
              />
            </FormField>
            <FormField label="Preferred payment account (optional)" htmlFor="credit-emi-account">
              <SearchableSelect
                id="credit-emi-account"
                value={value.defaultWalletId}
                onChange={(next) => update('defaultWalletId', next)}
                options={[
                  { value: '', label: 'Choose when recording payment' },
                  ...wallets
                    .filter(
                      (wallet) =>
                        wallet.currency.trim().toUpperCase() === currency.trim().toUpperCase(),
                    )
                    .map((wallet) => ({ value: wallet.id, label: wallet.name })),
                ]}
              />
            </FormField>
            <FormField label="Payment category (optional)" htmlFor="credit-emi-category">
              <CategoryCombobox
                id="credit-emi-category"
                value={value.categoryId}
                onChange={(next) => update('categoryId', next)}
                categories={categories.categories}
                kind="EXPENSE"
                loading={categories.loading}
                error={categories.error}
                onRetry={categories.reload}
                onCreate={categories.createCategory}
              />
            </FormField>
          </div>
          <p className="help-text">
            This creates a linked expense in Monthly plan. Each recorded payment lowers the same
            debt and restores credit. Nothing is paid automatically; interest is not calculated
            separately.
          </p>
        </section>
      )}
    </div>
  );
}

function FacilityEditor({
  facility,
  currency,
  wallets,
  busy,
  onClose,
  onSave,
}: {
  facility: CreditFacility | null;
  currency: string;
  wallets: Wallet[];
  busy: boolean;
  onClose: () => void;
  onSave: (input: CreateCreditFacilityInput) => Promise<void>;
}) {
  const [name, setName] = useState(facility?.name ?? '');
  const [provider, setProvider] = useState(facility?.provider ?? '');
  const [kind, setKind] = useState<CreditFacilityKind>(facility?.kind ?? 'CREDIT_CARD');
  const [limit, setLimit] = useState(facility?.creditLimit ?? '');
  const [status, setStatus] = useState<CreditFacilityStatus>(facility?.status ?? 'ACTIVE');
  const [statementDay, setStatementDay] = useState(String(facility?.statementDay ?? ''));
  const [paymentDueDay, setPaymentDueDay] = useState(String(facility?.paymentDueDay ?? ''));
  const [note, setNote] = useState(facility?.note ?? '');
  const [withOpening, setWithOpening] = useState(false);
  const [usage, setUsage] = useState(() => emptyUsage('Opening balance'));
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (!name.trim()) throw new Error('Give this credit facility a name.');
      if (!validateMoney(limit))
        throw new Error('Enter a positive credit limit with at most two decimals.');
      if (withOpening && units(usage.amount) > units(limit) && !usage.allowOverLimit)
        throw new Error('Confirm the over-limit borrowing, or correct the amount.');
      await onSave({
        name: name.trim(),
        provider: provider.trim() || null,
        kind,
        creditLimit: limit,
        status,
        statementDay: statementDay ? Number(statementDay) : null,
        paymentDueDay: paymentDueDay ? Number(paymentDueDay) : null,
        note: note.trim() || null,
        ...(!facility && withOpening ? { openingUsage: usageInput(usage) } : {}),
      });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={facility ? 'Edit credit facility' : 'Add credit facility'}
      description="Track a credit card, pay-later account, or lender's credit line."
      size="lg"
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
    >
      <form className="stack" onSubmit={submit}>
        <FormError>{error}</FormError>
        <fieldset className={styles.fieldset} disabled={busy}>
          <div className="form-grid">
            <FormField label="Name" htmlFor="credit-name" required>
              <input
                id="credit-name"
                className="input"
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="My credit card or Amazon Pay Later"
                autoFocus
              />
            </FormField>
            <FormField label="Provider (optional)" htmlFor="credit-provider">
              <input
                id="credit-provider"
                className="input"
                maxLength={100}
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                placeholder="Bank or finance provider"
              />
            </FormField>
            <FormField label="Credit type" htmlFor="credit-kind" required>
              <SearchableSelect
                id="credit-kind"
                value={kind}
                onChange={setKind}
                options={kindOptions}
              />
            </FormField>
            <FormField label={`Credit limit (${currency})`} htmlFor="credit-limit" required>
              <MoneyInput
                id="credit-limit"
                required
                value={limit}
                onChange={setLimit}
                placeholder="0.00"
              />
            </FormField>
            <FormField label="Tracking status" htmlFor="credit-status">
              <SearchableSelect
                id="credit-status"
                value={status}
                onChange={setStatus}
                options={statusOptions}
              />
            </FormField>
            <FormField label="Note (optional)" htmlFor="credit-note">
              <input
                id="credit-note"
                className="input"
                maxLength={1000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </FormField>
            <FormField label="Statement day (optional)" htmlFor="credit-statement-day">
              <input
                id="credit-statement-day"
                className="input"
                type="number"
                min="1"
                max="31"
                step="1"
                value={statementDay}
                onChange={(event) => setStatementDay(event.target.value)}
                placeholder="Day of month"
              />
            </FormField>
            <FormField label="Payment due day (optional)" htmlFor="credit-due-day">
              <input
                id="credit-due-day"
                className="input"
                type="number"
                min="1"
                max="31"
                step="1"
                value={paymentDueDay}
                onChange={(event) => setPaymentDueDay(event.target.value)}
                placeholder="Day of month"
              />
            </FormField>
          </div>
          <p className="help-text">
            Statement and due days are reference notes, not automatically generated bills or
            reminders. Tracking status does not freeze or close your real lender account. Do not
            enter card numbers, CVV, PIN, or passwords.
          </p>
          {facility && units(limit) < units(facility.usedCredit) && (
            <Notice warning>
              The new limit is below the current used amount of{' '}
              <Money amount={facility.usedCredit} currency={currency} />. Your debt stays unchanged
              and the excess will show as over limit.
            </Notice>
          )}
          {facility && status === 'CLOSED' && units(facility.usedCredit) > 0n && (
            <Notice warning>
              Closing archives this facility but does not clear its debt. It stays in liabilities,
              used-credit totals, and any existing EMI plan until paid off.
            </Notice>
          )}
          {!facility && (
            <>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={withOpening}
                  onChange={(event) => {
                    setWithOpening(event.target.checked);
                    if (event.target.checked) {
                      setUsage((current) => ({
                        ...current,
                        monthlyPaymentDueDay: paymentDueDay || current.monthlyPaymentDueDay,
                      }));
                    }
                  }}
                />
                I already have borrowing on this credit facility
              </label>
              {withOpening && (
                <>
                  <Notice>
                    If the debt is already in Portfolio, leave this unchecked. Add the facility
                    first, then use “Link existing liability” to avoid counting it twice. If this
                    debt is already represented by a negative account balance, do not add it again
                    here: that would count the debt twice in net worth. Reconcile how that account
                    is tracked first; FinPilot does not move or convert existing account debt.
                  </Notice>
                  <UsageFields
                    value={usage}
                    onChange={setUsage}
                    available={limit || '0'}
                    wallets={wallets}
                    currency={currency}
                    opening
                  />
                </>
              )}
            </>
          )}
        </fieldset>
        <SubmitActions
          busy={busy}
          onClose={onClose}
          label={facility ? 'Save changes' : 'Add credit facility'}
        />
      </form>
    </Modal>
  );
}

function UsageEditor({
  facility,
  currency,
  wallets,
  busy,
  onClose,
  onSave,
}: {
  facility: CreditFacility;
  currency: string;
  wallets: Wallet[];
  busy: boolean;
  onClose: () => void;
  onSave: (input: CreateCreditUsageInput) => Promise<void>;
}) {
  const [value, setValue] = useState(() => ({
    ...emptyUsage(),
    monthlyPaymentDueDay: String(facility.paymentDueDay ?? 1),
  }));
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (units(value.amount) > units(facility.availableCredit) && !value.allowOverLimit)
        throw new Error('Confirm the over-limit borrowing, or correct the amount.');
      await onSave(usageInput(value));
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Record usage · ${facility.name}`}
      description="Add a new borrowing, not a repayment."
      size="lg"
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
    >
      <form className="stack" onSubmit={submit}>
        <FormError>{error}</FormError>
        <Notice>
          Available to use: <Money amount={facility.availableCredit} currency={currency} />. This
          creates one liability and reduces your available credit; it does not move money in your
          accounts. If this debt is already in Portfolio, link it instead. Do not add debt already
          represented by a negative account balance: that would count it twice in net worth.
        </Notice>
        <fieldset className={styles.fieldset} disabled={busy}>
          <UsageFields
            value={value}
            onChange={setValue}
            available={facility.availableCredit}
            wallets={wallets}
            currency={currency}
          />
        </fieldset>
        <p className="help-text">
          In this tracker, repayments are recorded as expenses. Do not record the original purchase
          again as a cash expense, or your expense totals will be counted twice.
        </p>
        <SubmitActions busy={busy} onClose={onClose} label="Record credit usage" />
      </form>
    </Modal>
  );
}

function LinkEditor({
  facility,
  busy,
  currency,
  onClose,
  onSave,
}: {
  facility: CreditFacility;
  busy: boolean;
  currency: string;
  onClose: () => void;
  onSave: (id: string) => Promise<void>;
}) {
  const liabilities = useResource(() => portfolioApi.listLiabilities(), []);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const eligible = liabilities.data?.data.filter((item) => !item.creditFacilityId) ?? [];
  const target = eligible.find((item) => item.id === selected);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (!selected) throw new Error('Choose an existing liability.');
      await onSave(selected);
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    }
  }
  return (
    <Modal
      open
      title={`Link existing liability · ${facility.name}`}
      description="Connect debt you already track. No duplicate liability or transaction is created."
      onClose={onClose}
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
    >
      <form onSubmit={submit} className="stack">
        <FormError>{error}</FormError>
        <AsyncBoundary
          loading={liabilities.loading}
          error={liabilities.error}
          onRetry={() => void liabilities.reload()}
          emptyMedia={false}
        >
          <FormField label="Existing liability" htmlFor="credit-link-liability" required>
            <SearchableSelect
              id="credit-link-liability"
              value={selected}
              onChange={setSelected}
              options={[
                { value: '', label: 'Choose a liability' },
                ...eligible.map((item) => ({
                  value: item.id,
                  label: item.name,
                  description: item.monthlyPayment
                    ? 'Existing EMI plan is preserved'
                    : 'No EMI plan',
                })),
              ]}
              disabled={busy}
            />
          </FormField>
          {!eligible.length && (
            <p className="help-text">
              No unlinked liabilities are available. Record new usage here, or unlink a liability
              from its current credit facility first.
            </p>
          )}
        </AsyncBoundary>
        {target && (
          <Notice>
            This links <Money amount={target.balance} currency={currency} /> of existing debt. Your
            overall liabilities and net worth will not change.
            {units(target.balance) > units(facility.availableCredit) &&
              ' This will put the facility over its tracked limit; linking still preserves the real existing debt.'}
          </Notice>
        )}
        <SubmitActions
          busy={busy}
          submitDisabled={liabilities.loading || Boolean(liabilities.error) || !selected}
          onClose={onClose}
          label="Link liability"
        />
      </form>
    </Modal>
  );
}

function CorrectionEditor({
  facility,
  liability,
  busy,
  currency,
  onClose,
  onSave,
}: {
  facility: CreditFacility;
  liability: Liability;
  busy: boolean;
  currency: string;
  onClose: () => void;
  onSave: (input: CorrectCreditUsageInput) => Promise<void>;
}) {
  const [balance, setBalance] = useState(liability.balance);
  const [asOf, setAsOf] = useState(today());
  const [note, setNote] = useState(liability.note ?? '');
  const [allowOverLimit, setAllowOverLimit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projected = units(facility.usedCredit) - units(liability.balance) + units(balance);
  const increasesOverLimit =
    projected > units(facility.creditLimit) && units(balance) > units(liability.balance);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (!validateMoney(balance, true))
        throw new Error('Enter zero or a positive outstanding amount, with at most two decimals.');
      if (increasesOverLimit && !allowOverLimit)
        throw new Error('Confirm the over-limit correction, or correct the amount.');
      await onSave({ balance, asOf, note: note.trim() || null, allowOverLimit });
    } catch (caught) {
      setError(getApiErrorMessage(caught));
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Correct outstanding · ${liability.name}`}
      description="For a lender refund, fee, or a statement correction — not a payment from your account."
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
    >
      <form className="stack" onSubmit={submit}>
        <FormError>{error}</FormError>
        <fieldset disabled={busy} className={styles.fieldset}>
          <div className="form-grid">
            <FormField label="New outstanding amount" htmlFor="credit-correction-balance" required>
              <MoneyInput
                id="credit-correction-balance"
                required
                value={balance}
                onChange={setBalance}
              />
            </FormField>
            <FormField label="As of" htmlFor="credit-correction-date" required>
              <input
                id="credit-correction-date"
                className="input"
                type="date"
                required
                max={today()}
                value={asOf}
                onChange={(event) => setAsOf(event.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Reason / note (optional)" htmlFor="credit-correction-note">
            <textarea
              id="credit-correction-note"
              className="textarea"
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="For example: merchant refund shown on statement"
            />
          </FormField>
          <Notice>
            Outstanding changes from <Money amount={liability.balance} currency={currency} /> to{' '}
            <Money amount={balance || '0'} currency={currency} />. This updates liabilities, net
            worth, and available credit without changing any account or creating a transaction. Past
            payments are not erased.
          </Notice>
          {increasesOverLimit && (
            <label className={styles.checkbox}>
              <input
                type="checkbox"
                checked={allowOverLimit}
                onChange={(event) => setAllowOverLimit(event.target.checked)}
              />
              I confirm this correction increases borrowing beyond the tracked limit.
            </label>
          )}
        </fieldset>
        <SubmitActions busy={busy} onClose={onClose} label="Save correction" />
      </form>
    </Modal>
  );
}

type Editor =
  | { kind: 'facility'; facility: CreditFacility | null }
  | { kind: 'usage' | 'link'; facility: CreditFacility }
  | { kind: 'correction'; facility: CreditFacility; liability: Liability };
type Confirmation =
  | { kind: 'delete'; facility: CreditFacility }
  | { kind: 'unlink'; facility: CreditFacility; liability: Liability };

export default function CreditFacilitiesPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const targetedId = searchParams.get('facility');
  const credit = useResource(() => creditFacilitiesApi.getCreditFacilities(), []);
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const currency = credit.data?.summary.currency ?? user?.baseCurrency ?? 'INR';
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<LiabilityPaymentTarget | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const scrolledId = useRef<string | null>(null);

  useEffect(() => {
    if (!targetedId || credit.loading || scrolledId.current === targetedId) return;
    const element = document.getElementById(`credit-facility-${targetedId}`);
    if (!element) return;
    scrolledId.current = targetedId;
    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [credit.loading, credit.data, targetedId]);

  function closeEditor() {
    if (!inFlight.current) setEditor(null);
  }
  async function mutate(operation: () => Promise<unknown>, message: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await operation();
      setEditor(null);
      setConfirmation(null);
      setPaymentTarget(null);
      toast.success(message);
      await Promise.all([credit.reload(), wallets.reload()]);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function confirm() {
    if (!confirmation) return;
    try {
      if (confirmation.kind === 'delete')
        await mutate(
          () => creditFacilitiesApi.deleteCreditFacility(confirmation.facility.id),
          'Credit facility removed.',
        );
      else
        await mutate(
          () =>
            creditFacilitiesApi.unlinkLiability(
              confirmation.facility.id,
              confirmation.liability.id,
            ),
          'Liability unlinked. The debt and payment history are preserved.',
        );
    } catch (caught) {
      toast.error(getApiErrorMessage(caught));
    }
  }

  async function recordPayment(input: CreateLiabilityPaymentInput) {
    if (!paymentTarget) return;
    setPaymentError(null);
    try {
      await mutate(
        () => portfolioApi.recordLiabilityPayment(paymentTarget.liability.id, input),
        'Payment recorded. Liability and available credit updated.',
      );
    } catch (caught) {
      setPaymentError(getApiErrorMessage(caught));
    }
  }

  function borrowing(facility: CreditFacility, liability: Liability) {
    const paid = units(liability.balance) === 0n;
    return (
      <div className={styles.borrowing} key={liability.id}>
        <div className={styles.borrowingHeading}>
          <div>
            <Link to={`/portfolio?liability=${liability.id}`} className={styles.borrowingName}>
              {liability.name}
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
            <small>
              {paid ? (
                'Paid off'
              ) : liability.monthlyPayment ? (
                <>
                  <Money amount={liability.monthlyPayment} currency={currency} /> monthly EMI
                </>
              ) : (
                'No monthly EMI plan'
              )}
            </small>
          </div>
          <strong>
            <Money amount={liability.balance} currency={currency} />
          </strong>
        </div>
        <div className={styles.borrowingActions}>
          {!paid && (
            <>
              <button
                className="button button-secondary button-small"
                onClick={() => {
                  setPaymentError(null);
                  setPaymentTarget({ liability, mode: 'CUSTOM' });
                }}
              >
                Record payment
              </button>
              <button
                className="button button-ghost button-small"
                onClick={() => {
                  setPaymentError(null);
                  setPaymentTarget({ liability, mode: 'FULL' });
                }}
              >
                Pay in full
              </button>
            </>
          )}
          {(!paid || liability.monthlyPayment) && (
            <Link
              className="button button-ghost button-small"
              to={`/monthly-plan?liability=${liability.id}`}
            >
              {liability.monthlyPayment ? 'EMI plan' : 'Set up EMI'}
            </Link>
          )}
          <Link
            className="button button-ghost button-small"
            to={`/portfolio?liability=${liability.id}`}
          >
            History / undo
          </Link>
        </div>
        <div className={styles.borrowingActions}>
          <button
            className={styles.textButton}
            onClick={() => setEditor({ kind: 'correction', facility, liability })}
          >
            Correct outstanding
          </button>
          <button
            className={styles.textButton}
            onClick={() => setConfirmation({ kind: 'unlink', facility, liability })}
          >
            <Unlink size={13} aria-hidden="true" />
            Unlink
          </button>
        </div>
      </div>
    );
  }

  function facilityCard(facility: CreditFacility) {
    const overLimit = units(facility.overLimit) > 0n;
    const outstanding = facility.liabilities.filter((item) => units(item.balance) > 0n);
    const paid = facility.liabilities.filter((item) => units(item.balance) === 0n);
    const utilization = Number(facility.utilizationPercent);
    const isActive = facility.status === 'ACTIVE';
    const unused = fromMinorUnits(
      units(facility.creditLimit) > units(facility.usedCredit)
        ? units(facility.creditLimit) - units(facility.usedCredit)
        : 0n,
    );
    return (
      <article
        className={`${styles.card}${targetedId === facility.id ? ` ${styles.targeted}` : ''}`}
        id={`credit-facility-${facility.id}`}
        key={facility.id}
        aria-label={facility.name}
      >
        <div className={styles.cardHeading}>
          <span className={styles.cardIcon}>
            <CreditCard size={23} aria-hidden="true" />
          </span>
          <div className={styles.cardTitle}>
            <small>
              {kindOptions.find((item) => item.value === facility.kind)?.label}
              {facility.provider ? ` · ${facility.provider}` : ''}
            </small>
            <h2>{facility.name}</h2>
          </div>
          <button
            className="icon-button"
            aria-label={`Edit ${facility.name}`}
            onClick={() => setEditor({ kind: 'facility', facility })}
          >
            <Pencil size={16} />
          </button>
        </div>
        <div className={styles.creditBalance}>
          <div>
            <small>Used credit</small>
            <strong>
              <Money amount={facility.usedCredit} currency={currency} />
            </strong>
          </div>
          <span className={`${styles.status}${!isActive ? ` ${styles.mutedStatus}` : ''}`}>
            {facility.status.toLowerCase()}
          </span>
        </div>
        <div className={styles.utilizationCopy}>
          <span>
            Limit <Money amount={facility.creditLimit} currency={currency} />
          </span>
          <span>{facility.utilizationPercent}% used</span>
        </div>
        <div
          className={`${styles.utilization}${overLimit ? ` ${styles.overLimitBar}` : ''}`}
          role="progressbar"
          aria-label={`${facility.name} credit utilization`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, Math.max(0, Number.isFinite(utilization) ? utilization : 0))}
          aria-valuetext={`${facility.utilizationPercent}% used${overLimit ? ', over limit' : ''}`}
        >
          <span style={{ width: `${Math.min(100, Math.max(0, utilization || 0))}%` }} />
        </div>
        <div className={styles.available}>
          <span>{isActive ? 'Available to use' : 'Unused limit (not available to use)'}</span>
          <strong>
            <Money amount={isActive ? facility.availableCredit : unused} currency={currency} />
          </strong>
        </div>
        {overLimit && (
          <p className={styles.overLimit}>
            <ShieldAlert size={16} aria-hidden="true" />
            <Money amount={facility.overLimit} currency={currency} /> over limit
          </p>
        )}
        {(facility.statementDay || facility.paymentDueDay) && (
          <p className={styles.referenceDays}>
            {facility.statementDay ? `Statement day ${facility.statementDay}` : ''}
            {facility.statementDay && facility.paymentDueDay ? ' · ' : ''}
            {facility.paymentDueDay ? `Payment due day ${facility.paymentDueDay}` : ''}
            <small>Reference only; use the lender statement for the actual bill.</small>
          </p>
        )}
        {facility.note && <p className={styles.facilityNote}>{facility.note}</p>}
        <div className={styles.cardActions}>
          <button
            className="button button-primary button-small"
            disabled={!isActive}
            onClick={() => setEditor({ kind: 'usage', facility })}
          >
            <Plus size={16} aria-hidden="true" />
            Record usage
          </button>
          <button
            className="button button-secondary button-small"
            onClick={() => setEditor({ kind: 'link', facility })}
          >
            <Link2 size={15} aria-hidden="true" />
            Link existing liability
          </button>
        </div>
        {!isActive && (
          <p className="help-text">
            New usage is disabled. Existing debt can still be repaid or corrected.
          </p>
        )}
        <details className={styles.borrowings} open={targetedId === facility.id ? true : undefined}>
          <summary>
            <span>
              Borrowings <span className={styles.count}>{outstanding.length} outstanding</span>
            </span>
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          {outstanding.length ? (
            outstanding.map((item) => borrowing(facility, item))
          ) : (
            <p className={styles.emptyBorrowing}>
              No outstanding borrowing linked to this facility.
            </p>
          )}
          {paid.length > 0 && (
            <details className={styles.paidGroup}>
              <summary>Show paid-off borrowings ({paid.length})</summary>
              {paid.map((item) => borrowing(facility, item))}
            </details>
          )}
          {!facility.liabilities.length && (
            <button
              className={styles.textButton}
              onClick={() => setConfirmation({ kind: 'delete', facility })}
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete empty facility
            </button>
          )}
        </details>
      </article>
    );
  }

  const facilities = credit.data?.facilities ?? [];
  const current = facilities.filter((item) => item.status !== 'CLOSED');
  const closed = facilities.filter((item) => item.status === 'CLOSED');
  const summary = credit.data?.summary;
  return (
    <AppShell
      title="Credit"
      eyebrow="My money"
      actions={
        <button
          className="button button-primary"
          onClick={() => setEditor({ kind: 'facility', facility: null })}
        >
          <Plus size={18} aria-hidden="true" />
          Add credit facility
        </button>
      }
    >
      <PageIntro>
        Your credit cards, pay-later accounts, and credit lines in one place. Track the limit, what
        you owe, and what is still available.
      </PageIntro>
      <AsyncBoundary
        loading={credit.loading}
        error={credit.error}
        onRetry={() => void credit.reload()}
        emptyMedia={false}
      >
        {summary && (
          <div className={styles.stats}>
            <div className={styles.stat}>
              <small>Total tracked limit</small>
              <strong>
                <Money amount={summary.totalLimit} currency={currency} />
              </strong>
              <span>
                Across {summary.facilityCount}{' '}
                {summary.facilityCount === 1 ? 'facility' : 'facilities'}, including archived
              </span>
            </div>
            <div className={styles.stat}>
              <small>Total used / owed</small>
              <strong>
                <Money amount={summary.totalUsed} currency={currency} />
              </strong>
              <span>Already included in Portfolio liabilities</span>
            </div>
            <div className={`${styles.stat} ${styles.availableStat}`}>
              <small>Available to use</small>
              <strong>
                <Money amount={summary.totalAvailable} currency={currency} />
              </strong>
              <span>Only active credit facilities</span>
            </div>
            <div className={styles.stat}>
              <small>Over limit</small>
              <strong className={units(summary.totalOverLimit) > 0n ? styles.danger : undefined}>
                <Money amount={summary.totalOverLimit} currency={currency} />
              </strong>
              <span>Amount above individual tracked limits</span>
            </div>
          </div>
        )}
        <Notice>
          Unused credit is borrowing capacity, not money in your accounts or an asset. Used credit
          is counted once as a liability. This is a manual tracker, not a live lender balance or a
          payment service.
        </Notice>
        {current.length > 0 ? (
          <section
            className={`record-grid ${styles.facilities}`}
            aria-label="Current credit facilities"
          >
            {current.map(facilityCard)}
          </section>
        ) : (
          <section className={styles.empty}>
            <CreditCard size={30} aria-hidden="true" />
            <h2>
              {closed.length
                ? 'No active or frozen credit facilities'
                : 'Add your first credit facility'}
            </h2>
            <p>
              Start with the credit limit. Add existing borrowing, record new usage, or link a
              liability you already track.
            </p>
            <button
              className="button button-primary"
              onClick={() => setEditor({ kind: 'facility', facility: null })}
            >
              <Plus size={16} aria-hidden="true" />
              Add credit facility
            </button>
          </section>
        )}
        {closed.length > 0 && (
          <details
            className={styles.archive}
            open={closed.some((item) => item.id === targetedId) ? true : undefined}
          >
            <summary>
              <span>Show closed credit facilities ({closed.length})</span>
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <p className="help-text">
              Closed does not mean paid off. Any remaining debt still counts in used credit and your
              liabilities.
            </p>
            <div className={`record-grid ${styles.facilities}`}>{closed.map(facilityCard)}</div>
          </details>
        )}
        <section className={styles.explainer}>
          <SectionHeader title="How credit connects to your money" />
          <div className={styles.explainerGrid}>
            <p>
              <strong>Record usage</strong>A borrowing becomes one liability. You can optionally
              create a linked EMI in Monthly plan.
            </p>
            <p>
              <strong>Record a repayment</strong>Choose the paying account. One expense is recorded,
              debt falls, and available credit is restored. FinPilot does not send money.
            </p>
            <p>
              <strong>Correct or undo</strong>Use Correct outstanding for a refund or fee. For an
              accidental payment, open History / undo and reverse the original record.
            </p>
          </div>
          <p className="help-text">
            Repayments are expenses in this manual model, so do not also enter the same credit
            purchase as a separate cash expense. Interest, statement billing, lender holds, minimum
            payments, and installment fees are not automatically calculated.
          </p>
        </section>
      </AsyncBoundary>
      {editor?.kind === 'facility' && (
        <FacilityEditor
          key={editor.facility?.id ?? 'new'}
          facility={editor.facility}
          currency={currency}
          wallets={wallets.data?.data ?? []}
          busy={busy}
          onClose={closeEditor}
          onSave={(input) =>
            mutate(
              () =>
                editor.facility
                  ? creditFacilitiesApi.updateCreditFacility(editor.facility.id, input)
                  : creditFacilitiesApi.createCreditFacility(input),
              editor.facility ? 'Credit facility updated.' : 'Credit facility added.',
            )
          }
        />
      )}
      {editor?.kind === 'usage' && (
        <UsageEditor
          facility={editor.facility}
          currency={currency}
          wallets={wallets.data?.data ?? []}
          busy={busy}
          onClose={closeEditor}
          onSave={(input) =>
            mutate(
              () => creditFacilitiesApi.recordCreditUsage(editor.facility.id, input),
              'Usage recorded. Your liability and optional EMI plan are linked.',
            )
          }
        />
      )}
      {editor?.kind === 'link' && (
        <LinkEditor
          facility={editor.facility}
          currency={currency}
          busy={busy}
          onClose={closeEditor}
          onSave={(id) =>
            mutate(
              () => creditFacilitiesApi.linkLiability(editor.facility.id, id),
              'Existing liability linked without duplicating debt.',
            )
          }
        />
      )}
      {editor?.kind === 'correction' && (
        <CorrectionEditor
          facility={editor.facility}
          liability={editor.liability}
          currency={currency}
          busy={busy}
          onClose={closeEditor}
          onSave={(input) =>
            mutate(
              () =>
                creditFacilitiesApi.correctUsage(editor.facility.id, editor.liability.id, input),
              'Outstanding corrected. Accounts and past transactions are unchanged.',
            )
          }
        />
      )}
      <LiabilityPaymentModal
        target={paymentTarget}
        wallets={wallets.data?.data ?? []}
        walletsLoading={wallets.loading}
        walletsError={wallets.error}
        currency={currency}
        today={today()}
        busy={busy}
        error={paymentError}
        onRetryWallets={() => void wallets.reload()}
        onClose={() => {
          if (!inFlight.current) {
            setPaymentTarget(null);
            setPaymentError(null);
          }
        }}
        onSubmit={recordPayment}
      />
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={
          confirmation?.kind === 'unlink'
            ? 'Unlink this liability?'
            : 'Delete this empty credit facility?'
        }
        message={
          confirmation?.kind === 'unlink'
            ? `“${confirmation.liability.name}” will stop using the limit of “${confirmation.facility.name}”. Its debt, monthly plan, and payment history stay in Portfolio. Only unlink if it no longer belongs to this facility.`
            : 'This removes the empty credit tracker. No lender account is affected.'
        }
        confirmLabel={confirmation?.kind === 'unlink' ? 'Unlink liability' : 'Delete facility'}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => {
          if (!inFlight.current) setConfirmation(null);
        }}
      />
    </AppShell>
  );
}
