import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { AlertTriangle, Info, Landmark, WalletCards } from 'lucide-react';
import type {
  CreateLiabilityPaymentInput,
  Liability,
  LiabilityPaymentMode,
  Wallet,
} from '../types';
import { fromMinorUnits, remainingMonthlyPayment, toMinorUnits } from '../utils/liabilityPayment';
import { FormError, FormField } from './FormFeedback';
import { Modal } from './Modal';
import { Money } from './Money';
import { MoneyInput } from './MoneyInput';
import { SearchableSelect } from './SearchableSelect';

export interface LiabilityPaymentTarget {
  liability: Liability;
  mode: LiabilityPaymentMode;
}

interface LiabilityPaymentForm {
  walletId: string;
  amount: string;
  occurredAt: string;
  note: string;
}

interface LiabilityPaymentModalProps {
  target: LiabilityPaymentTarget | null;
  wallets: Wallet[];
  walletsLoading: boolean;
  walletsError: unknown;
  currency: string;
  today: string;
  busy: boolean;
  error: string | null;
  onRetryWallets: () => void;
  onClose: () => void;
  onSubmit: (input: CreateLiabilityPaymentInput) => Promise<void>;
}

const positiveMoneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

function paymentCopy(target: LiabilityPaymentTarget | null) {
  switch (target?.mode) {
    case 'MONTHLY':
      return {
        title: "Record this month's EMI",
        description: 'Record only the remaining monthly amount. FinPilot calculates it on save.',
        submit: 'Record monthly EMI',
      };
    case 'FULL':
      return {
        title: `Record ${target.liability.name} as paid in full`,
        description: 'Record the exact outstanding balance as one linked account expense.',
        submit: 'Record paid in full',
      };
    default:
      return {
        title: 'Record a custom payment',
        description: 'Choose any positive amount up to the outstanding balance.',
        submit: 'Record payment',
      };
  }
}

export function LiabilityPaymentModal({
  target,
  wallets,
  walletsLoading,
  walletsError,
  currency,
  today,
  busy,
  error,
  onRetryWallets,
  onClose,
  onSubmit,
}: LiabilityPaymentModalProps) {
  const normalizedCurrency = currency.trim().toUpperCase();
  const eligibleWallets = useMemo(
    () => wallets.filter((wallet) => wallet.currency.trim().toUpperCase() === normalizedCurrency),
    [normalizedCurrency, wallets],
  );
  const form = useForm<LiabilityPaymentForm>({
    defaultValues: { walletId: '', amount: '', occurredAt: today, note: '' },
  });
  const selectedWalletId = useWatch({ control: form.control, name: 'walletId' });
  const customAmount = useWatch({ control: form.control, name: 'amount' });
  const selectedWallet = eligibleWallets.find(({ id }) => id === selectedWalletId);
  const copy = paymentCopy(target);
  const fixedAmount = target
    ? target.mode === 'FULL'
      ? target.liability.balance
      : target.mode === 'MONTHLY'
        ? remainingMonthlyPayment(target.liability)
        : null
    : null;
  const shownAmount = target?.mode === 'CUSTOM' ? customAmount : fixedAmount;
  const otherCurrencyCount = wallets.length - eligibleWallets.length;
  const targetIdentity = target ? `${target.liability.id}:${target.mode}` : '';
  const selectedWalletBalance = selectedWallet ? toMinorUnits(selectedWallet.balance) : null;
  const paymentAmount = shownAmount ? toMinorUnits(shownAmount) : null;
  const projectedWalletBalance =
    selectedWalletBalance !== null && paymentAmount !== null
      ? selectedWalletBalance - paymentAmount
      : null;

  useEffect(() => {
    if (!targetIdentity) return;
    form.reset({
      walletId: '',
      amount: '',
      occurredAt: today,
      note: '',
    });
  }, [form, targetIdentity, today]);

  useEffect(() => {
    if (!targetIdentity || !eligibleWallets.length) return;
    const currentWalletId = form.getValues('walletId');
    if (!eligibleWallets.some(({ id }) => id === currentWalletId)) {
      form.setValue('walletId', eligibleWallets[0].id);
    }
  }, [eligibleWallets, form, targetIdentity]);

  async function submit(values: LiabilityPaymentForm) {
    if (!target) return;
    const input: CreateLiabilityPaymentInput = {
      mode: target.mode,
      walletId: values.walletId,
      occurredAt: values.occurredAt,
      note: values.note.trim() || null,
    };
    if (target.mode === 'CUSTOM') input.amount = values.amount;
    await onSubmit(input);
  }

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
    >
      {target && (
        <form onSubmit={form.handleSubmit(submit)} className="stack">
          <FormError>{error}</FormError>

          <section className="liability-payment-summary" aria-label="Payment summary">
            <span className="row-icon portfolio-liability-icon" aria-hidden="true">
              <Landmark size={18} />
            </span>
            <div>
              <small>{target.liability.name}</small>
              <strong>
                <Money amount={target.liability.balance} currency={currency} /> outstanding
              </strong>
            </div>
            <div className="liability-payment-amount">
              <small>{target.mode === 'CUSTOM' ? 'Payment amount' : 'Payment preview'}</small>
              <strong>
                {shownAmount && positiveMoneyPattern.test(shownAmount) ? (
                  <Money amount={shownAmount} currency={currency} />
                ) : (
                  'Enter below'
                )}
              </strong>
            </div>
          </section>

          {target.mode === 'CUSTOM' && (
            <FormField
              label="Payment amount"
              htmlFor="liability-payment-amount"
              hint={`Up to the ${target.liability.balance} outstanding balance`}
              required
              error={form.formState.errors.amount?.message}
            >
              <Controller
                control={form.control}
                name="amount"
                rules={{
                  required: 'Payment amount is required.',
                  pattern: {
                    value: positiveMoneyPattern,
                    message: 'Use a positive amount with at most two decimals.',
                  },
                  validate: (value) => {
                    const amount = toMinorUnits(value);
                    const balance = toMinorUnits(target.liability.balance);
                    if (amount === null || amount <= 0n)
                      return 'Payment amount must be greater than zero.';
                    if (balance !== null && amount > balance) {
                      return 'Payment amount cannot exceed the outstanding balance.';
                    }
                    return true;
                  },
                }}
                render={({ field }) => (
                  <MoneyInput
                    id="liability-payment-amount"
                    className="input"
                    placeholder="0.00"
                    autoFocus
                    {...field}
                  />
                )}
              />
            </FormField>
          )}

          <div className="form-grid">
            <FormField
              label="Pay from account"
              htmlFor="liability-payment-wallet"
              hint={`Only owned ${normalizedCurrency} accounts are eligible`}
              required
              error={form.formState.errors.walletId?.message}
            >
              <Controller
                control={form.control}
                name="walletId"
                rules={{ required: 'Choose an account.' }}
                render={({ field, fieldState }) => (
                  <SearchableSelect
                    id="liability-payment-wallet"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    options={[
                      { value: '', label: 'Choose account' },
                      ...eligibleWallets.map((wallet) => ({
                        value: wallet.id,
                        label: wallet.name,
                        description: `${wallet.currency.trim().toUpperCase()} ${wallet.balance}`,
                        keywords: [wallet.type, wallet.currency],
                      })),
                    ]}
                    placeholder="Search eligible accounts"
                    disabled={walletsLoading || Boolean(walletsError) || !eligibleWallets.length}
                    loading={walletsLoading}
                    required
                    invalid={Boolean(fieldState.error)}
                  />
                )}
              />
            </FormField>
            <FormField
              label="Payment date"
              htmlFor="liability-payment-date"
              hint="This date is used for monthly EMI status"
              required
              error={form.formState.errors.occurredAt?.message}
            >
              <input
                id="liability-payment-date"
                className="input"
                type="date"
                min={target.mode === 'MONTHLY' ? `${today.slice(0, 7)}-01` : undefined}
                max={today}
                {...form.register('occurredAt', {
                  required: 'Payment date is required.',
                  validate: (value) => {
                    if (value > today) return 'Payment date cannot be in the future.';
                    if (target.mode === 'MONTHLY' && value.slice(0, 7) !== today.slice(0, 7)) {
                      return "Choose a date in the current month for this month's EMI.";
                    }
                    return true;
                  },
                })}
              />
            </FormField>
          </div>

          {walletsLoading && <p className="help-text">Loading your accounts…</p>}
          {Boolean(walletsError) && (
            <div className="liability-payment-notice is-warning" role="alert">
              <AlertTriangle size={17} aria-hidden="true" />
              <span>Accounts could not be loaded. Try again before recording the payment.</span>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={onRetryWallets}
              >
                Retry accounts
              </button>
            </div>
          )}
          {!walletsLoading && !walletsError && !eligibleWallets.length && (
            <div className="liability-payment-notice is-warning" role="alert">
              <WalletCards size={17} aria-hidden="true" />
              <span>
                Add an owned {normalizedCurrency} account before recording this payment. Other
                currencies cannot be mixed without an exchange rate.
              </span>
              <Link
                className="button button-secondary button-small"
                to="/accounts"
                onClick={onClose}
              >
                Manage accounts
              </Link>
            </div>
          )}
          {otherCurrencyCount > 0 && eligibleWallets.length > 0 && (
            <p className="help-text">
              {otherCurrencyCount} other-currency account
              {otherCurrencyCount === 1 ? ' is' : 's are'} hidden from this payment.
            </p>
          )}
          {selectedWallet && projectedWalletBalance !== null && projectedWalletBalance < 0n && (
            <div className="liability-payment-notice" role="note">
              <Info size={17} aria-hidden="true" />
              <span>
                This payment will change {selectedWallet.name} from{' '}
                <Money amount={selectedWallet.balance} currency={selectedWallet.currency} /> to{' '}
                <Money
                  amount={fromMinorUnits(projectedWalletBalance)}
                  currency={selectedWallet.currency}
                />
                . Negative balances are allowed, so you can continue after checking the account.
              </span>
            </div>
          )}

          <FormField
            label="Payment note"
            htmlFor="liability-payment-note"
            hint="Optional · appears on the linked transaction"
            error={form.formState.errors.note?.message}
          >
            <textarea
              id="liability-payment-note"
              className="textarea"
              maxLength={1000}
              placeholder="EMI month, confirmation reference, or other context"
              {...form.register('note', {
                maxLength: { value: 1000, message: 'Use 1,000 characters or fewer.' },
              })}
            />
          </FormField>

          <div className="liability-payment-effect" role="note">
            This records a payment you already made; FinPilot does not send money to the lender. The
            full recorded amount lowers the liability; this basic tracker does not split interest
            from principal. It creates one expense transaction and lowers the selected account by
            the same exact amount, so net worth stays unchanged.
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="button button-primary"
              disabled={busy || walletsLoading || Boolean(walletsError) || !eligibleWallets.length}
            >
              {busy ? 'Recording payment…' : copy.submit}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default LiabilityPaymentModal;
