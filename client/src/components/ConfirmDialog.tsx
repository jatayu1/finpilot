import type { ReactNode } from 'react';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

const buttonBase = {
  borderRadius: 'var(--radius-sm, 8px)',
  padding: '9px 14px',
  cursor: 'pointer',
  font: 'inherit',
  fontWeight: 650,
} as const;

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onCancel}
      title={title}
      size="sm"
      closeOnBackdrop={!busy}
      showCloseButton={!busy}
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            style={{
              ...buttonBase,
              border: '1px solid var(--border, #d0d5dd)',
              background: 'var(--surface, #fff)',
              color: 'var(--text, #101828)',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            style={{
              ...buttonBase,
              border: 0,
              background: tone === 'danger' ? 'var(--danger, #f04438)' : 'var(--primary, #4f46e5)',
              color: '#fff',
              opacity: busy ? 0.65 : 1,
            }}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--text-muted, #667085)' }}>{message}</p>
    </Modal>
  );
}

export default ConfirmDialog;
