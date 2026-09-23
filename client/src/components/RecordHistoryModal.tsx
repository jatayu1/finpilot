import { CalendarDays, History, RotateCcw, WalletCards } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FinancialRecordSummary } from '../types';
import { FormError } from './FormFeedback';
import { Modal } from './Modal';
import { Money } from './Money';
import styles from './RecordHistoryModal.module.css';

export interface RecordHistoryModalProps {
  open: boolean;
  title: string;
  description?: string;
  filters?: ReactNode;
  currency: string;
  records: FinancialRecordSummary[];
  loading: boolean;
  error: string | null;
  busy: boolean;
  onRetry: () => void;
  onClose: () => void;
  onRequestReverse: (record: FinancialRecordSummary) => void;
}

function readableDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function RecordHistoryModal({
  open,
  title,
  description,
  filters,
  currency,
  records,
  loading,
  error,
  busy,
  onRetry,
  onClose,
  onRequestReverse,
}: RecordHistoryModalProps) {
  const close = busy ? () => undefined : onClose;

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      size="md"
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
      footer={
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>
          Close
        </button>
      }
    >
      {filters && <div className={styles.filters}>{filters}</div>}
      <div className={styles.content} aria-busy={loading || busy}>
        {loading ? (
          <div className={styles.state} role="status" aria-live="polite">
            <History size={28} aria-hidden="true" />
            <strong>Loading recorded entries…</strong>
          </div>
        ) : error ? (
          <div className={styles.state}>
            <FormError>{error}</FormError>
            <button
              type="button"
              className="button button-secondary button-small"
              disabled={busy}
              onClick={onRetry}
            >
              Try again
            </button>
          </div>
        ) : records.length === 0 ? (
          <div className={styles.state} role="status">
            <History size={30} aria-hidden="true" />
            <strong>No recorded entries</strong>
            <span>There is nothing to reverse for this month.</span>
          </div>
        ) : (
          <ul className={styles.list} aria-label="Recorded entries">
            {records.map((record) => (
              <li className={styles.row} key={record.id} data-transaction-id={record.id}>
                <div className={styles.recordMain}>
                  <strong className={styles.amount}>
                    <Money amount={record.amount} currency={currency} />
                  </strong>
                  <div className={styles.metadata}>
                    <span>
                      <CalendarDays size={14} aria-hidden="true" />
                      {readableDate(record.occurredAt)}
                    </span>
                    <span>
                      <WalletCards size={14} aria-hidden="true" />
                      {record.wallet.name}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  data-transaction-id={record.id}
                  aria-label={`Reverse ${record.amount} ${currency} record from ${record.wallet.name} on ${readableDate(record.occurredAt)}`}
                  onClick={() => onRequestReverse(record)}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  Reverse
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

export default RecordHistoryModal;
