import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Banknote,
  Building2,
  CreditCard,
  Pencil,
  Plus,
  RefreshCcw,
  Smartphone,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { MoneyInput } from '../components/MoneyInput';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, walletsApi } from '../services';
import type { CreateWalletInput, Wallet, WalletType } from '../types';
import { useResource } from '../hooks/useResource';

const walletIcons: Record<WalletType, typeof Banknote> = {
  CASH: Banknote,
  BANK: Building2,
  CARD: CreditCard,
  DIGITAL: Smartphone,
};

type WalletForm = CreateWalletInput;

export default function AccountsPage() {
  const { user } = useAuth();
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Wallet | null>(null);
  const [adjusting, setAdjusting] = useState<Wallet | null>(null);
  const [deleting, setDeleting] = useState<Wallet | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<WalletForm>({
    defaultValues: { name: '', type: 'BANK', currency: user?.baseCurrency ?? 'INR' },
  });
  const adjustForm = useForm<{ targetBalance: string }>({ defaultValues: { targetBalance: '' } });

  useEffect(() => {
    if (editing) reset({ name: editing.name, type: editing.type, currency: editing.currency });
    else reset({ name: '', type: 'BANK', currency: user?.baseCurrency ?? 'INR' });
  }, [editing, reset, user?.baseCurrency]);

  function openCreate() {
    setEditing(null);
    setFormError(null);
    setEditorOpen(true);
  }
  function openEdit(wallet: Wallet) {
    setEditing(wallet);
    setFormError(null);
    setEditorOpen(true);
  }

  async function saveWallet(values: WalletForm) {
    setBusy(true);
    setFormError(null);
    try {
      if (editing) await walletsApi.updateWallet(editing.id, values);
      else await walletsApi.createWallet(values);
      toast.success(editing ? 'Account updated.' : 'Account created.');
      setEditorOpen(false);
      setEditing(null);
      await wallets.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function adjustBalance(values: { targetBalance: string }) {
    if (!adjusting) return;
    setBusy(true);
    setFormError(null);
    try {
      await walletsApi.adjustWallet(adjusting.id, values);
      toast.success('Balance reconciled with an adjustment transaction.');
      setAdjusting(null);
      adjustForm.reset();
      await wallets.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeWallet() {
    if (!deleting) return;
    setBusy(true);
    try {
      await walletsApi.deleteWallet(deleting.id);
      toast.success('Empty account deleted.');
      setDeleting(null);
      await wallets.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Accounts with transactions cannot be deleted.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Accounts"
      eyebrow="My money"
      actions={
        <button className="button button-primary" onClick={openCreate}>
          <Plus size={17} /> New account
        </button>
      }
    >
      <PageIntro>
        Each account is one cash, bank, card, or digital wallet. Balances are maintained by ledger
        transactions and are never typed directly.
      </PageIntro>
      <AsyncBoundary
        loading={wallets.loading}
        error={wallets.error}
        onRetry={wallets.reload}
        isEmpty={!wallets.data?.data.length}
        emptyTitle="No accounts yet"
        emptyMessage="Create your first account to start recording money."
        emptyAction={
          <button className="button button-primary" onClick={openCreate}>
            Create account
          </button>
        }
      >
        <div className="record-grid">
          {wallets.data?.data.map((wallet) => {
            const Icon = walletIcons[wallet.type];
            return (
              <article className="card interactive" key={wallet.id}>
                <div className="split">
                  <span className="row-icon">
                    <Icon size={19} />
                  </span>
                  <span className="badge badge-muted">{wallet.type}</span>
                </div>
                <p className="muted" style={{ margin: '20px 0 4px' }}>
                  {wallet.name}
                </p>
                <h2 style={{ marginBottom: 18 }}>
                  <Money amount={wallet.balance} currency={wallet.currency} />
                </h2>
                <div className="cluster">
                  <button
                    className="button button-secondary button-small"
                    onClick={() => {
                      setAdjusting(wallet);
                      setFormError(null);
                      adjustForm.reset({ targetBalance: wallet.balance });
                    }}
                  >
                    <RefreshCcw size={14} /> Adjust
                  </button>
                  <button
                    className="button button-ghost button-small"
                    onClick={() => openEdit(wallet)}
                  >
                    <Pencil size={14} /> Edit
                  </button>
                  <button
                    className="button button-ghost button-small"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => setDeleting(wallet)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            );
          })}
          <button type="button" className="card interactive add-item-card" onClick={openCreate}>
            <span className="add-item-card-icon" aria-hidden="true">
              <Plus size={30} />
            </span>
            <span className="add-item-card-copy">
              <strong>Add another account</strong>
              <small>Cash, bank, card, or digital wallet</small>
            </span>
          </button>
        </div>
      </AsyncBoundary>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit account' : 'Create account'}
        description="Balance is intentionally absent from this form."
      >
        <form onSubmit={handleSubmit(saveWallet)} className="stack">
          <FormError>{formError}</FormError>
          <FormField label="Account name" required error={errors.name?.message}>
            <input
              className="input"
              {...register('name', {
                required: 'Name is required.',
                maxLength: { value: 60, message: 'Use 60 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-grid">
            <FormField label="Type" required>
              <select className="select" {...register('type', { required: true })}>
                <option value="CASH">Cash</option>
                <option value="BANK">Bank</option>
                <option value="CARD">Card</option>
                <option value="DIGITAL">Digital wallet</option>
              </select>
            </FormField>
            <FormField label="Currency" required error={errors.currency?.message}>
              <input
                className="input"
                maxLength={3}
                {...register('currency', {
                  required: 'Currency is required.',
                  pattern: { value: /^[A-Za-z]{3}$/, message: 'Use a three-letter code.' },
                  setValueAs: (value: string) => value.toUpperCase(),
                })}
              />
            </FormField>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setEditorOpen(false)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save account'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={!!adjusting}
        onClose={() => setAdjusting(null)}
        title={`Adjust ${adjusting?.name ?? 'account'}`}
        description="Enter the real-world balance. FinPilot posts the signed difference as an ADJUSTMENT transaction."
      >
        <form onSubmit={adjustForm.handleSubmit(adjustBalance)} className="stack">
          <FormError>{formError}</FormError>
          <FormField
            label="Target balance"
            required
            error={adjustForm.formState.errors.targetBalance?.message}
          >
            <Controller
              control={adjustForm.control}
              name="targetBalance"
              rules={{
                required: 'Target balance is required.',
                pattern: {
                  value: /^-?\d+(?:\.\d{1,2})?$/,
                  message: 'Use a number with at most two decimals.',
                },
              }}
              render={({ field }) => <MoneyInput {...field} allowNegative />}
            />
          </FormField>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setAdjusting(null)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              Post adjustment
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title="Delete account?"
        message="Only an account with no transaction history can be deleted. The API returns 409 when it is still in use."
        confirmLabel="Delete account"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeWallet}
      />
    </AppShell>
  );
}
