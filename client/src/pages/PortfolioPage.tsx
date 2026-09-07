import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BadgeIndianRupee,
  Building2,
  CalendarDays,
  CarFront,
  ChartNoAxesCombined,
  CircleCheck,
  CreditCard,
  HandCoins,
  Info,
  Landmark,
  Package,
  Pencil,
  Plus,
  Trash2,
  WalletCards,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro, SectionHeader } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormError, FormField } from '../components/FormFeedback';
import {
  LiabilityPaymentModal,
  type LiabilityPaymentTarget,
} from '../components/LiabilityPaymentModal';
import { Modal } from '../components/Modal';
import { Money } from '../components/Money';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useResource } from '../hooks/useResource';
import { getApiErrorMessage, monthlyPlansApi, portfolioApi, walletsApi } from '../services';
import { estimateLiabilityPayoff, remainingMonthlyPayment } from '../utils/liabilityPayment';
import type {
  Asset,
  AssetKind,
  CreateAssetInput,
  CreateLiabilityInput,
  CreateLiabilityPaymentInput,
  Liability,
  LiabilityKind,
} from '../types';

const nonNegativeMoneyPattern = /^\d{1,12}(?:\.\d{1,2})?$/;

const assetKinds: Array<{ value: AssetKind; label: string }> = [
  { value: 'PROPERTY', label: 'Property' },
  { value: 'VEHICLE', label: 'Vehicle' },
  { value: 'INVESTMENT', label: 'Investment' },
  { value: 'OTHER', label: 'Other' },
];

const liabilityKinds: Array<{ value: LiabilityKind; label: string }> = [
  { value: 'LOAN', label: 'Loan' },
  { value: 'CREDIT_CARD', label: 'Credit card' },
  { value: 'OTHER', label: 'Other' },
];

const assetIcons: Record<AssetKind, typeof Building2> = {
  PROPERTY: Building2,
  VEHICLE: CarFront,
  INVESTMENT: ChartNoAxesCombined,
  OTHER: Package,
};

const liabilityIcons: Record<LiabilityKind, typeof Landmark> = {
  LOAN: Landmark,
  CREDIT_CARD: CreditCard,
  OTHER: BadgeIndianRupee,
};

const assetKindLabels = Object.fromEntries(
  assetKinds.map(({ value, label }) => [value, label]),
) as Record<AssetKind, string>;
const liabilityKindLabels = Object.fromEntries(
  liabilityKinds.map(({ value, label }) => [value, label]),
) as Record<LiabilityKind, string>;

type AssetForm = {
  name: string;
  kind: AssetKind;
  value: string;
  asOf: string;
  note: string;
};

type LiabilityForm = {
  name: string;
  kind: LiabilityKind;
  balance: string;
  monthlyPayment: string;
  monthlyPaymentDueDay: string;
  asOf: string;
  note: string;
};

type DeleteTarget =
  { recordType: 'asset'; record: Asset } | { recordType: 'liability'; record: Liability };

const PORTFOLIO_TIME_ZONE = 'Asia/Kolkata';
const portfolioDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PORTFOLIO_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const emiCountFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

function portfolioToday(now = new Date()): string {
  const parts = Object.fromEntries(
    portfolioDateFormatter
      .formatToParts(now)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function readableDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(parsed);
}

function recordCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function isZeroMoney(value: string): boolean {
  return /^0+(?:\.0{1,2})?$/.test(value.trim());
}

export default function PortfolioPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const targetLiabilityId = searchParams.get('liability');
  const today = portfolioToday();
  const currentPlanMonth = today.slice(0, 7);
  const portfolio = useResource(() => portfolioApi.getPortfolio(), []);
  const wallets = useResource(() => walletsApi.listWallets(), []);
  const monthlyPlans = useResource(() => monthlyPlansApi.getMonthlyPlans(currentPlanMonth), []);

  const [assetEditorOpen, setAssetEditorOpen] = useState(false);
  const [liabilityEditorOpen, setLiabilityEditorOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [editingLiability, setEditingLiability] = useState<Liability | null>(null);
  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<LiabilityPaymentTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [assetFormError, setAssetFormError] = useState<string | null>(null);
  const [liabilityFormError, setLiabilityFormError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const paymentInFlight = useRef(false);
  const handledTargetRef = useRef<string | null>(null);

  const assetForm = useForm<AssetForm>({
    defaultValues: { name: '', kind: 'PROPERTY', value: '', asOf: today, note: '' },
  });
  const liabilityForm = useForm<LiabilityForm>({
    defaultValues: {
      name: '',
      kind: 'LOAN',
      balance: '',
      monthlyPayment: '',
      monthlyPaymentDueDay: '1',
      asOf: today,
      note: '',
    },
  });

  useEffect(() => {
    if (!targetLiabilityId || handledTargetRef.current === targetLiabilityId || portfolio.loading) {
      return;
    }
    const target = portfolio.data?.liabilities.find(
      (liability) => liability.id === targetLiabilityId,
    );
    if (!target) return;
    handledTargetRef.current = targetLiabilityId;
    window.setTimeout(() => {
      document.getElementById(`portfolio-liability-${target.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 0);
  }, [portfolio.data?.liabilities, portfolio.loading, targetLiabilityId]);

  function openCreateAsset() {
    setEditingAsset(null);
    setAssetFormError(null);
    assetForm.reset({ name: '', kind: 'PROPERTY', value: '', asOf: portfolioToday(), note: '' });
    setAssetEditorOpen(true);
  }

  function openEditAsset(asset: Asset) {
    setEditingAsset(asset);
    setAssetFormError(null);
    assetForm.reset({
      name: asset.name,
      kind: asset.kind,
      value: asset.value,
      asOf: asset.asOf,
      note: asset.note ?? '',
    });
    setAssetEditorOpen(true);
  }

  function closeAssetEditor() {
    if (busy) return;
    setAssetEditorOpen(false);
    setEditingAsset(null);
    setAssetFormError(null);
  }

  function openCreateLiability() {
    setEditingLiability(null);
    setLiabilityFormError(null);
    liabilityForm.reset({
      name: '',
      kind: 'LOAN',
      balance: '',
      monthlyPayment: '',
      monthlyPaymentDueDay: '1',
      asOf: portfolioToday(),
      note: '',
    });
    setLiabilityEditorOpen(true);
  }

  function openEditLiability(liability: Liability) {
    setEditingLiability(liability);
    setLiabilityFormError(null);
    liabilityForm.reset({
      name: liability.name,
      kind: liability.kind,
      balance: liability.balance,
      monthlyPayment: liability.monthlyPayment ?? '',
      monthlyPaymentDueDay: String(liability.monthlyPaymentDueDay ?? 1),
      asOf: liability.asOf,
      note: liability.note ?? '',
    });
    setLiabilityEditorOpen(true);
  }

  function closeLiabilityEditor() {
    if (busy) return;
    setLiabilityEditorOpen(false);
    setEditingLiability(null);
    setLiabilityFormError(null);
  }

  async function saveAsset(values: AssetForm) {
    const input: CreateAssetInput = {
      name: values.name.trim(),
      kind: values.kind,
      value: values.value,
      asOf: values.asOf,
      note: values.note.trim() || null,
    };

    setBusy(true);
    setAssetFormError(null);
    try {
      if (editingAsset) await portfolioApi.updateAsset(editingAsset.id, input);
      else await portfolioApi.createAsset(input);
      toast.success(editingAsset ? 'Asset updated.' : 'Asset added to your portfolio.');
      setAssetEditorOpen(false);
      setEditingAsset(null);
      await portfolio.reload();
    } catch (error) {
      setAssetFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveLiability(values: LiabilityForm) {
    const input: CreateLiabilityInput = {
      name: values.name.trim(),
      kind: values.kind,
      balance: values.balance,
      monthlyPayment: values.monthlyPayment.trim() || null,
      monthlyPaymentDueDay: values.monthlyPayment.trim()
        ? Number(values.monthlyPaymentDueDay)
        : undefined,
      asOf: values.asOf,
      note: values.note.trim() || null,
    };

    setBusy(true);
    setLiabilityFormError(null);
    try {
      if (editingLiability) await portfolioApi.updateLiability(editingLiability.id, input);
      else await portfolioApi.createLiability(input);
      toast.success(editingLiability ? 'Liability updated.' : 'Liability added to your portfolio.');
      setLiabilityEditorOpen(false);
      setEditingLiability(null);
      await Promise.all([portfolio.reload(), monthlyPlans.reload()]);
    } catch (error) {
      setLiabilityFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function openPayment(liability: Liability, mode: LiabilityPaymentTarget['mode']) {
    if (isZeroMoney(liability.balance)) {
      toast('This liability is already paid off.');
      return;
    }
    if (mode === 'MONTHLY' && (!liability.monthlyPayment || liability.paidThisMonth)) return;
    setPaymentError(null);
    setPaymentTarget({ liability, mode });
  }

  function closePayment() {
    if (paymentBusy) return;
    setPaymentTarget(null);
    setPaymentError(null);
  }

  async function recordPayment(input: CreateLiabilityPaymentInput) {
    if (!paymentTarget || paymentInFlight.current) return;
    paymentInFlight.current = true;
    setPaymentBusy(true);
    setPaymentError(null);
    try {
      const result = await portfolioApi.recordLiabilityPayment(paymentTarget.liability.id, input);
      const paymentLabel = input.mode === 'FULL' ? 'Full payment' : 'Liability payment';
      toast.success(`${paymentLabel} recorded from your account.`);
      setPaymentTarget(null);
      await Promise.all([portfolio.reload(), wallets.reload(), monthlyPlans.reload()]);
      if (isZeroMoney(result.liability.balance)) toast.success('Liability paid off.');
    } catch (error) {
      setPaymentError(getApiErrorMessage(error, 'Could not record this liability payment.'));
    } finally {
      paymentInFlight.current = false;
      setPaymentBusy(false);
    }
  }

  async function removeRecord() {
    if (!deleting) return;
    setBusy(true);
    try {
      if (deleting.recordType === 'asset') {
        await portfolioApi.deleteAsset(deleting.record.id);
        toast.success('Asset removed.');
      } else {
        await portfolioApi.deleteLiability(deleting.record.id);
        toast.success('Liability removed.');
      }
      setDeleting(null);
      await Promise.all([portfolio.reload(), monthlyPlans.reload()]);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not remove this portfolio record.'));
    } finally {
      setBusy(false);
    }
  }

  const snapshot = portfolio.data;
  const summary = snapshot?.summary;
  const currency = summary?.currency ?? user?.baseCurrency ?? 'INR';
  const negativeNetWorth = summary?.netWorth.trim().startsWith('-') ?? false;

  return (
    <AppShell
      title="Portfolio"
      eyebrow="My money"
      actions={
        <>
          <button type="button" className="button button-secondary" onClick={openCreateLiability}>
            <Plus size={17} /> Add liability
          </button>
          <button type="button" className="button button-primary" onClick={openCreateAsset}>
            <Plus size={17} /> Add asset
          </button>
        </>
      }
    >
      <PageIntro>
        Bring the value you own and the balances you owe together with your accounts. Net worth is
        calculated on the server from values in your base currency.
      </PageIntro>

      <AsyncBoundary
        loading={portfolio.loading}
        error={portfolio.error}
        onRetry={portfolio.reload}
        isEmpty={!snapshot}
        emptyTitle="Portfolio unavailable"
        emptyMessage="Try loading your portfolio again."
        emptyMedia={false}
        minHeight={280}
      >
        {snapshot && summary && (
          <>
            <section className={`portfolio-hero${negativeNetWorth ? ' is-negative' : ''}`}>
              <div className="portfolio-net-worth">
                <p className="eyebrow">Current net worth</p>
                <h2>
                  <Money amount={summary.netWorth} currency={summary.currency} />
                </h2>
                <p>
                  Accounts plus manually valued assets, minus outstanding liabilities. Update each
                  record when its real-world value changes.
                </p>
                <div className="portfolio-counts" aria-label="Portfolio record counts">
                  <span>{recordCount(summary.assetCount, 'asset')}</span>
                  <span>{recordCount(summary.liabilityCount, 'liability', 'liabilities')}</span>
                  <span>{summary.currency}</span>
                </div>
              </div>

              <div
                className="portfolio-formula"
                aria-label="Net worth equals account balance plus asset value minus liability balance"
              >
                <div className="portfolio-formula-item">
                  <span className="portfolio-formula-icon">
                    <WalletCards size={20} aria-hidden="true" />
                  </span>
                  <small>Accounts</small>
                  <strong>
                    <Money amount={summary.walletBalance} currency={summary.currency} />
                  </strong>
                </div>
                <span className="portfolio-operator" aria-hidden="true">
                  +
                </span>
                <div className="portfolio-formula-item">
                  <span className="portfolio-formula-icon">
                    <Building2 size={20} aria-hidden="true" />
                  </span>
                  <small>Assets</small>
                  <strong>
                    <Money amount={summary.assetValue} currency={summary.currency} />
                  </strong>
                </div>
                <span className="portfolio-operator" aria-hidden="true">
                  −
                </span>
                <div className="portfolio-formula-item">
                  <span className="portfolio-formula-icon">
                    <Landmark size={20} aria-hidden="true" />
                  </span>
                  <small>Liabilities</small>
                  <strong>
                    <Money amount={summary.liabilityBalance} currency={summary.currency} />
                  </strong>
                </div>
              </div>
            </section>

            {summary.excludedWalletCount > 0 && (
              <div className="portfolio-currency-note" role="note">
                <Info size={18} aria-hidden="true" />
                <span>
                  {recordCount(summary.excludedWalletCount, 'account')} in another currency{' '}
                  {summary.excludedWalletCount === 1 ? 'is' : 'are'} excluded because live
                  exchange-rate conversion is not enabled. Assets and liabilities are recorded in{' '}
                  {summary.currency}.
                </span>
              </div>
            )}

            <section className="section" aria-label="Assets">
              <SectionHeader
                title="Assets"
                description="Property, vehicles, investments, and other things you own"
                action={
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={openCreateAsset}
                  >
                    <Plus size={14} /> Add asset
                  </button>
                }
              />
              <AsyncBoundary
                loading={false}
                isEmpty={!snapshot.assets.length}
                emptyTitle="No assets yet"
                emptyMessage="Add a manually valued asset to include it in your net worth."
                emptyMedia={false}
                emptyAction={
                  <button type="button" className="button button-primary" onClick={openCreateAsset}>
                    Add your first asset
                  </button>
                }
              >
                <div className="grid portfolio-record-grid">
                  {snapshot.assets.map((asset) => {
                    const Icon = assetIcons[asset.kind];
                    return (
                      <article className="card interactive portfolio-record" key={asset.id}>
                        <div className="portfolio-record-heading">
                          <span className="row-icon">
                            <Icon size={19} aria-hidden="true" />
                          </span>
                          <div>
                            <span className="badge badge-success">
                              {assetKindLabels[asset.kind]}
                            </span>
                            <h3>{asset.name}</h3>
                          </div>
                        </div>
                        <strong className="portfolio-record-value">
                          <Money amount={asset.value} currency={currency} />
                        </strong>
                        <span className="portfolio-as-of">
                          <CalendarDays size={14} aria-hidden="true" /> Valued{' '}
                          {readableDate(asset.asOf)}
                        </span>
                        {asset.note && <p className="portfolio-record-note">{asset.note}</p>}
                        <div className="cluster portfolio-record-actions">
                          <button
                            type="button"
                            className="button button-ghost button-small"
                            aria-label={`Edit ${asset.name}`}
                            onClick={() => openEditAsset(asset)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="button button-ghost button-small portfolio-delete-button"
                            aria-label={`Delete ${asset.name}`}
                            onClick={() => setDeleting({ recordType: 'asset', record: asset })}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </article>
                    );
                  })}
                  <button
                    type="button"
                    className="card interactive add-item-card portfolio-add-card"
                    onClick={openCreateAsset}
                  >
                    <span className="add-item-card-icon" aria-hidden="true">
                      <Plus size={30} />
                    </span>
                    <span className="add-item-card-copy">
                      <strong>Add another asset</strong>
                      <small>Record its latest value and valuation date</small>
                    </span>
                  </button>
                </div>
              </AsyncBoundary>
            </section>

            <section className="section" aria-label="Liabilities">
              <SectionHeader
                title="Liabilities"
                description="Loans, credit-card debt, and other outstanding balances"
                action={
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={openCreateLiability}
                  >
                    <Plus size={14} /> Add liability
                  </button>
                }
              />
              <AsyncBoundary
                loading={false}
                isEmpty={!snapshot.liabilities.length}
                emptyTitle="No liabilities yet"
                emptyMessage="Add what you owe so your net worth stays honest and complete."
                emptyMedia={false}
                emptyAction={
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={openCreateLiability}
                  >
                    Add your first liability
                  </button>
                }
              >
                <div className="grid portfolio-record-grid portfolio-liability-grid">
                  {snapshot.liabilities.map((liability) => {
                    const Icon = liabilityIcons[liability.kind];
                    const paidOff = isZeroMoney(liability.balance);
                    const monthlyDue = remainingMonthlyPayment(liability);
                    const hasMonthlyPlan = liability.monthlyPayment !== null;
                    const linkedMonthlyPlan = monthlyPlans.data?.plans.find(
                      (plan) => plan.liabilityId === liability.id,
                    );
                    const monthlyPlanApplies = linkedMonthlyPlan
                      ? linkedMonthlyPlan.isActive &&
                        currentPlanMonth >= linkedMonthlyPlan.startMonth &&
                        (!linkedMonthlyPlan.endMonth ||
                          currentPlanMonth <= linkedMonthlyPlan.endMonth) &&
                        linkedMonthlyPlan.monthState.status !== 'COMPLETED'
                      : !hasMonthlyPlan;
                    const payoffEstimate = estimateLiabilityPayoff(liability, today);
                    const installmentsLabel = payoffEstimate
                      ? `${emiCountFormatter.format(payoffEstimate.installmentsLeft)} EMI${payoffEstimate.installmentsLeft === 1n ? '' : 's'} left`
                      : null;
                    const paymentStatus = paidOff
                      ? 'PAID_OFF'
                      : hasMonthlyPlan
                        ? !monthlyPlanApplies
                          ? 'PLAN_INACTIVE'
                          : liability.paidThisMonth
                            ? 'PAID_THIS_MONTH'
                            : 'EMI_DUE'
                        : 'NO_SCHEDULE';
                    const paymentStatusLabel = paidOff
                      ? 'Paid off'
                      : hasMonthlyPlan
                        ? !monthlyPlanApplies
                          ? !linkedMonthlyPlan
                            ? 'Check monthly plan'
                            : !linkedMonthlyPlan.isActive
                              ? 'EMI paused'
                              : currentPlanMonth < linkedMonthlyPlan.startMonth
                                ? 'Starts later'
                                : 'EMI plan ended'
                          : liability.paidThisMonth
                            ? 'Paid this month'
                            : 'EMI due'
                        : 'No EMI set';
                    const paymentStatusTone: 'success' | 'warning' | 'neutral' = paidOff
                      ? 'success'
                      : hasMonthlyPlan && !monthlyPlanApplies
                        ? 'neutral'
                        : liability.paidThisMonth
                          ? 'success'
                          : hasMonthlyPlan && monthlyPlanApplies
                            ? 'warning'
                            : 'neutral';
                    return (
                      <article
                        id={`portfolio-liability-${liability.id}`}
                        className={`card portfolio-record portfolio-liability-record${paidOff ? ' is-paid-off' : ''}${targetLiabilityId === liability.id ? ' is-targeted' : ''}`}
                        key={liability.id}
                      >
                        <div className="liability-card-header">
                          <div className="portfolio-record-heading liability-card-identity">
                            <span className="row-icon portfolio-liability-icon">
                              <Icon size={19} aria-hidden="true" />
                            </span>
                            <div>
                              <span className="badge badge-muted">
                                {liabilityKindLabels[liability.kind]}
                              </span>
                              <h3>{liability.name}</h3>
                            </div>
                          </div>
                          <div className="liability-balance-block">
                            <span className="liability-balance-label">Outstanding balance</span>
                            <strong className="portfolio-record-value portfolio-record-value-negative">
                              <Money amount={liability.balance} currency={currency} />
                            </strong>
                            <span className="portfolio-as-of">
                              <CalendarDays size={14} aria-hidden="true" /> Updated{' '}
                              {readableDate(liability.asOf)}
                            </span>
                          </div>
                        </div>
                        <div
                          className={`liability-repayment-panel${paidOff || (monthlyPlanApplies && liability.paidThisMonth) ? ' is-complete' : ''}${!hasMonthlyPlan && !paidOff ? ' has-no-plan' : ''}`}
                        >
                          <div className="liability-repayment-heading">
                            <div>
                              <span className="liability-section-label">
                                Linked monthly expense
                              </span>
                              <strong>
                                {paidOff ? (
                                  'Balance cleared'
                                ) : liability.monthlyPayment ? (
                                  <>
                                    <Money amount={liability.monthlyPayment} currency={currency} />{' '}
                                    EMI
                                  </>
                                ) : (
                                  'No EMI plan'
                                )}
                              </strong>
                            </div>
                            <StatusBadge
                              status={paymentStatus}
                              label={paymentStatusLabel}
                              tone={paymentStatusTone}
                            />
                          </div>
                          {paidOff ? (
                            <p>
                              Nothing remains to pay. You can edit the liability if its balance
                              changes later.
                            </p>
                          ) : liability.monthlyPayment ? (
                            !monthlyPlanApplies ? (
                              <p>Resume or update this EMI from the Monthly plan page.</p>
                            ) : payoffEstimate && installmentsLabel ? (
                              <div
                                className="liability-payoff-estimate"
                                role="note"
                                aria-label={`${installmentsLabel}. Estimated completion ${payoffEstimate.completionMonth ?? 'is outside the supported calendar range'}. This principal-only estimate excludes interest and future changes.`}
                              >
                                <span>
                                  <CalendarDays size={13} aria-hidden="true" />
                                  <strong>{installmentsLabel}</strong>
                                </span>
                                <span>
                                  Est. completion{' '}
                                  <strong>
                                    {payoffEstimate.completionMonth ?? 'Beyond supported date'}
                                  </strong>
                                </span>
                                <small>Based on current balance and EMI; interest excluded.</small>
                              </div>
                            ) : null
                          ) : (
                            <p>Create an optional EMI plan for this debt from either page.</p>
                          )}
                          <Link
                            className="liability-monthly-plan-link"
                            to={`/monthly-plan?liability=${liability.id}`}
                          >
                            <CalendarDays size={13} aria-hidden="true" />
                            {hasMonthlyPlan ? 'Manage in Monthly plan' : 'Create in Monthly plan'}
                          </Link>
                        </div>
                        {liability.note && (
                          <p className="liability-card-note">
                            <Info size={14} aria-hidden="true" />
                            <span title={liability.note}>{liability.note}</span>
                          </p>
                        )}
                        {!paidOff && (
                          <div
                            className="liability-payment-actions"
                            role="group"
                            aria-label={`Payment actions for ${liability.name}`}
                          >
                            {hasMonthlyPlan ? (
                              monthlyPlanApplies &&
                              !liability.paidThisMonth && (
                                <button
                                  type="button"
                                  className="button button-primary liability-monthly-button"
                                  aria-label={`Record this month's EMI for ${liability.name}`}
                                  onClick={() => openPayment(liability, 'MONTHLY')}
                                >
                                  <HandCoins size={16} />
                                  <span className="liability-action-copy">
                                    <span className="liability-action-copy-wide">
                                      Record this month's EMI
                                    </span>
                                    <span className="liability-action-copy-compact">
                                      Record EMI
                                    </span>
                                  </span>
                                  {monthlyDue && (
                                    <span className="liability-action-amount">
                                      <Money amount={monthlyDue} currency={currency} />
                                    </span>
                                  )}
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                className="button button-secondary liability-monthly-button"
                                aria-label={`Create a linked monthly EMI for ${liability.name}`}
                                onClick={() => openEditLiability(liability)}
                              >
                                <CalendarDays size={16} /> Set EMI here
                              </button>
                            )}
                            <button
                              type="button"
                              className="button button-secondary"
                              aria-label={`Record a custom payment for ${liability.name}`}
                              onClick={() => openPayment(liability, 'CUSTOM')}
                            >
                              <BadgeIndianRupee size={16} />
                              <span className="liability-action-copy-wide">Custom payment</span>
                              <span className="liability-action-copy-compact">Custom</span>
                            </button>
                            <button
                              type="button"
                              className="button button-secondary"
                              aria-label={`Record ${liability.name} as paid in full`}
                              onClick={() => openPayment(liability, 'FULL')}
                            >
                              <CircleCheck size={16} />
                              <span className="liability-action-copy-wide">
                                Record paid in full
                              </span>
                              <span className="liability-action-copy-compact">Paid in full</span>
                            </button>
                          </div>
                        )}
                        <div className="portfolio-record-actions liability-manage-actions">
                          <span className="liability-manage-label">Manage liability</span>
                          <div className="cluster">
                            <button
                              type="button"
                              className="button button-ghost button-small"
                              aria-label={`Edit ${liability.name}`}
                              onClick={() => openEditLiability(liability)}
                            >
                              <Pencil size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              className="button button-ghost button-small portfolio-delete-button"
                              aria-label={`Delete ${liability.name}`}
                              onClick={() =>
                                setDeleting({ recordType: 'liability', record: liability })
                              }
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  <button
                    type="button"
                    className="card interactive add-item-card portfolio-add-card"
                    onClick={openCreateLiability}
                  >
                    <span
                      className="add-item-card-icon portfolio-liability-icon"
                      aria-hidden="true"
                    >
                      <Plus size={30} />
                    </span>
                    <span className="add-item-card-copy">
                      <strong>Add another liability</strong>
                      <small>Record the latest outstanding balance</small>
                    </span>
                  </button>
                </div>
              </AsyncBoundary>
            </section>
          </>
        )}
      </AsyncBoundary>

      <Modal
        open={assetEditorOpen}
        onClose={closeAssetEditor}
        title={editingAsset ? 'Edit asset' : 'Add asset'}
        description={`Enter a current manual value in ${currency}. You can update it whenever the valuation changes.`}
      >
        <form onSubmit={assetForm.handleSubmit(saveAsset)} className="stack">
          <FormError>{assetFormError}</FormError>
          <FormField
            label="Asset name"
            htmlFor="asset-name"
            required
            error={assetForm.formState.errors.name?.message}
          >
            <input
              id="asset-name"
              className="input"
              placeholder="Family home"
              autoFocus
              {...assetForm.register('name', {
                required: 'Asset name is required.',
                maxLength: { value: 100, message: 'Use 100 characters or fewer.' },
                validate: (value) => value.trim().length > 0 || 'Asset name is required.',
              })}
            />
          </FormField>
          <div className="form-grid">
            <FormField label="Asset kind" htmlFor="asset-kind" required>
              <select id="asset-kind" className="select" {...assetForm.register('kind')}>
                {assetKinds.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Current value"
              htmlFor="asset-value"
              required
              error={assetForm.formState.errors.value?.message}
            >
              <input
                id="asset-value"
                className="input"
                inputMode="decimal"
                placeholder="500000.00"
                {...assetForm.register('value', {
                  required: 'Current value is required.',
                  pattern: {
                    value: nonNegativeMoneyPattern,
                    message: 'Use a non-negative amount with at most two decimals.',
                  },
                })}
              />
            </FormField>
          </div>
          <FormField
            label="Valuation date"
            htmlFor="asset-as-of"
            hint="The date this value was accurate"
            required
            error={assetForm.formState.errors.asOf?.message}
          >
            <input
              id="asset-as-of"
              className="input"
              type="date"
              max={today}
              {...assetForm.register('asOf', {
                required: 'Valuation date is required.',
                validate: (value) => value <= today || 'Valuation date cannot be in the future.',
              })}
            />
          </FormField>
          <FormField
            label="Note"
            htmlFor="asset-note"
            hint="Optional · up to 1,000 characters"
            error={assetForm.formState.errors.note?.message}
          >
            <textarea
              id="asset-note"
              className="textarea"
              maxLength={1000}
              placeholder="Location, valuation source, or anything useful to remember"
              {...assetForm.register('note', {
                maxLength: { value: 1000, message: 'Use 1,000 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={closeAssetEditor}
            >
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : editingAsset ? 'Save changes' : 'Add asset'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={liabilityEditorOpen}
        onClose={closeLiabilityEditor}
        title={editingLiability ? 'Edit liability' : 'Add liability'}
        description={`Enter the outstanding balance in ${currency}. Update it as repayments change what you owe.`}
      >
        <form onSubmit={liabilityForm.handleSubmit(saveLiability)} className="stack">
          <FormError>{liabilityFormError}</FormError>
          <FormField
            label="Liability name"
            htmlFor="liability-name"
            required
            error={liabilityForm.formState.errors.name?.message}
          >
            <input
              id="liability-name"
              className="input"
              placeholder="Home loan"
              autoFocus
              {...liabilityForm.register('name', {
                required: 'Liability name is required.',
                maxLength: { value: 100, message: 'Use 100 characters or fewer.' },
                validate: (value) => value.trim().length > 0 || 'Liability name is required.',
              })}
            />
          </FormField>
          <div className="form-grid">
            <FormField label="Liability kind" htmlFor="liability-kind" required>
              <select id="liability-kind" className="select" {...liabilityForm.register('kind')}>
                {liabilityKinds.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label="Outstanding balance"
              htmlFor="liability-balance"
              hint="Do not repeat a debt already represented by a negative account balance."
              required
              error={liabilityForm.formState.errors.balance?.message}
            >
              <input
                id="liability-balance"
                className="input"
                inputMode="decimal"
                placeholder="100000.00"
                {...liabilityForm.register('balance', {
                  required: 'Outstanding balance is required.',
                  pattern: {
                    value: nonNegativeMoneyPattern,
                    message: 'Use a non-negative amount with at most two decimals.',
                  },
                })}
              />
            </FormField>
          </div>
          <div className="form-grid">
            <FormField
              label="Linked monthly EMI expense"
              htmlFor="liability-monthly-payment"
              hint="Optional · also appears on the Monthly plan page"
              error={liabilityForm.formState.errors.monthlyPayment?.message}
            >
              <input
                id="liability-monthly-payment"
                className="input"
                inputMode="decimal"
                placeholder="25000.00"
                {...liabilityForm.register('monthlyPayment', {
                  validate: (value) => {
                    if (!value) return true;
                    if (!nonNegativeMoneyPattern.test(value) || isZeroMoney(value)) {
                      return 'Use a monthly EMI greater than zero with at most two decimals.';
                    }
                    return true;
                  },
                })}
              />
            </FormField>
            <FormField
              label="EMI due day"
              htmlFor="liability-monthly-due-day"
              hint="Used only when an EMI amount is set"
              error={liabilityForm.formState.errors.monthlyPaymentDueDay?.message}
            >
              <input
                id="liability-monthly-due-day"
                className="input"
                type="number"
                min={1}
                max={31}
                {...liabilityForm.register('monthlyPaymentDueDay', {
                  validate: (value) => {
                    if (!liabilityForm.getValues('monthlyPayment')) return true;
                    const day = Number(value);
                    return (
                      (Number.isInteger(day) && day >= 1 && day <= 31) ||
                      'Choose a due day from 1 to 31.'
                    );
                  },
                })}
              />
            </FormField>
          </div>
          <FormField
            label="Balance date"
            htmlFor="liability-as-of"
            hint="The date this balance was accurate"
            required
            error={liabilityForm.formState.errors.asOf?.message}
          >
            <input
              id="liability-as-of"
              className="input"
              type="date"
              max={today}
              {...liabilityForm.register('asOf', {
                required: 'Balance date is required.',
                validate: (value) => value <= today || 'Balance date cannot be in the future.',
              })}
            />
          </FormField>
          <FormField
            label="Note"
            htmlFor="liability-note"
            hint="Optional · up to 1,000 characters"
            error={liabilityForm.formState.errors.note?.message}
          >
            <textarea
              id="liability-note"
              className="textarea"
              maxLength={1000}
              placeholder="Lender, account reference, repayment context, or other details"
              {...liabilityForm.register('note', {
                maxLength: { value: 1000, message: 'Use 1,000 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={closeLiabilityEditor}
            >
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : editingLiability ? 'Save changes' : 'Add liability'}
            </button>
          </div>
        </form>
      </Modal>

      <LiabilityPaymentModal
        target={paymentTarget}
        wallets={wallets.data?.data ?? []}
        walletsLoading={wallets.loading}
        walletsError={wallets.error}
        currency={currency}
        today={today}
        busy={paymentBusy}
        error={paymentError}
        onRetryWallets={wallets.reload}
        onClose={closePayment}
        onSubmit={recordPayment}
      />

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.recordType ?? 'record'}?`}
        message={
          deleting
            ? deleting.recordType === 'liability'
              ? `${deleting.record.name} will be permanently removed and your net worth will be recalculated. Any linked payment transactions stay in your ledger as ordinary history.`
              : `${deleting.record.name} will be permanently removed and your net worth will be recalculated.`
            : ''
        }
        confirmLabel={`Delete ${deleting?.recordType ?? 'record'}`}
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={removeRecord}
      />
    </AppShell>
  );
}
