import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Pencil, Plus, Power, Tags } from 'lucide-react';
import toast from 'react-hot-toast';
import { AppShell, PageIntro } from '../../components/AppShell';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { FormError, FormField } from '../../components/FormFeedback';
import { StaticArtwork } from '../../components/StaticArtwork';
import { Modal } from '../../components/Modal';
import { Money } from '../../components/Money';
import { StatusBadge } from '../../components/StatusBadge';
import { getApiErrorMessage, serviceApi } from '../../services';
import type {
  AdvisorService,
  CreateAdvisorServiceInput,
  PricingType,
  ServiceInterval,
} from '../../types';
import { useResource } from '../../hooks/useResource';
import serviceCatalogueArt from '../../assets/images/service-catalogue.svg';

interface ServiceForm {
  title: string;
  description: string;
  pricingType: PricingType;
  amount: string;
  interval: ServiceInterval | '';
}

export default function ServicesManagerPage() {
  const services = useResource(() => serviceApi.listMyServices(), []);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AdvisorService | null>(null);
  const [retiring, setRetiring] = useState<AdvisorService | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<ServiceForm>({
    defaultValues: {
      title: '',
      description: '',
      pricingType: 'ONE_TIME',
      amount: '',
      interval: '',
    },
  });
  const pricingType = useWatch({ control, name: 'pricingType' });
  useEffect(() => {
    reset(
      editing
        ? {
            title: editing.title,
            description: editing.description,
            pricingType: editing.pricingType,
            amount: editing.amount,
            interval: editing.interval ?? '',
          }
        : { title: '', description: '', pricingType: 'ONE_TIME', amount: '', interval: '' },
    );
  }, [editing, reset]);
  async function submit(values: ServiceForm) {
    setBusy(true);
    setFormError(null);
    const input: CreateAdvisorServiceInput = {
      title: values.title,
      description: values.description,
      pricingType: values.pricingType,
      amount: values.amount,
      interval: values.pricingType === 'RECURRING' ? values.interval || null : null,
    };
    try {
      if (editing) await serviceApi.updateService(editing.id, input);
      else await serviceApi.createService(input);
      toast.success(editing ? 'Service updated.' : 'Service created.');
      setOpen(false);
      setEditing(null);
      await services.reload();
    } catch (error) {
      setFormError(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function retire() {
    if (!retiring) return;
    setBusy(true);
    try {
      await serviceApi.retireService(retiring.id);
      toast.success('Service retired; past engagements keep their reference.');
      setRetiring(null);
      await services.reload();
    } catch (error) {
      toast.error(getApiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      title="Services"
      eyebrow="Provider area"
      actions={
        <button
          className="button button-primary"
          onClick={() => {
            setEditing(null);
            setFormError(null);
            setOpen(true);
          }}
        >
          <Plus size={17} /> New service
        </button>
      }
    >
      <PageIntro>
        Offer one-time or recurring-priced coaching. Recurring describes the service price only;
        automatic billing is deliberately deferred.
      </PageIntro>
      <AsyncBoundary
        loading={services.loading}
        error={services.error}
        onRetry={services.reload}
        isEmpty={!services.data?.data.length}
        emptyTitle="Add your first service"
        emptyMessage="Members need an active service to hire you."
        emptyAction={
          <button className="button button-primary" onClick={() => setOpen(true)}>
            Create service
          </button>
        }
      >
        <div className="grid grid-3">
          {services.data?.data.map((service) => (
            <article className="card interactive" key={service.id}>
              <div className="split">
                <span className="row-icon">
                  <Tags size={17} />
                </span>
                <StatusBadge
                  status={service.isActive ? 'ACTIVE' : 'ENDED'}
                  label={service.isActive ? 'Active' : 'Retired'}
                />
              </div>
              <h3 style={{ margin: '16px 0 5px' }}>{service.title}</h3>
              <p className="muted">{service.description}</p>
              <h2>
                <Money amount={service.amount} currency="INR" />{' '}
                {service.pricingType === 'RECURRING' && (
                  <small className="muted">/ {service.interval?.toLowerCase()}</small>
                )}
              </h2>
              <div className="cluster">
                <button
                  className="button button-secondary button-small"
                  onClick={() => {
                    setEditing(service);
                    setFormError(null);
                    setOpen(true);
                  }}
                >
                  <Pencil size={14} /> Edit
                </button>
                {service.isActive && (
                  <button
                    className="button button-danger button-small"
                    onClick={() => setRetiring(service)}
                  >
                    <Power size={14} /> Retire
                  </button>
                )}
              </div>
            </article>
          ))}
          <StaticArtwork src={serviceCatalogueArt} variant="landscape" />
        </div>
      </AsyncBoundary>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? 'Edit service' : 'Create service'}
      >
        <form className="stack" onSubmit={handleSubmit(submit)}>
          <FormError>{formError}</FormError>
          <FormField label="Title" required error={errors.title?.message}>
            <input
              className="input"
              {...register('title', {
                required: 'Title is required.',
                maxLength: { value: 120, message: 'Use 120 characters or fewer.' },
              })}
            />
          </FormField>
          <FormField label="Description" required error={errors.description?.message}>
            <textarea
              className="textarea"
              {...register('description', {
                required: 'Description is required.',
                maxLength: { value: 2000, message: 'Use 2,000 characters or fewer.' },
              })}
            />
          </FormField>
          <div className="form-grid">
            <FormField label="Pricing" required>
              <select className="select" {...register('pricingType')}>
                <option value="ONE_TIME">One time</option>
                <option value="RECURRING">Recurring price</option>
              </select>
            </FormField>
            <FormField label="Amount" required error={errors.amount?.message}>
              <input
                className="input"
                inputMode="decimal"
                {...register('amount', {
                  required: 'Amount is required.',
                  pattern: { value: /^\d+(?:\.\d{1,2})?$/, message: 'Use at most two decimals.' },
                  validate: (value) => Number(value) > 0 || 'Amount must be positive.',
                })}
              />
            </FormField>
          </div>
          {pricingType === 'RECURRING' && (
            <FormField label="Interval" required error={errors.interval?.message}>
              <select
                className="select"
                {...register('interval', {
                  required: 'Interval is required for recurring pricing.',
                })}
              >
                <option value="">Choose interval</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
              </select>
            </FormField>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save service'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={!!retiring}
        title="Retire service?"
        message="It disappears from your public profile, but the database row stays so existing engagements keep their service history."
        confirmLabel="Retire service"
        busy={busy}
        onCancel={() => setRetiring(null)}
        onConfirm={retire}
      />
    </AppShell>
  );
}
