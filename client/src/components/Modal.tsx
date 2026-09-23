import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
  showCloseButton?: boolean;
}

const modalWidths = { sm: 420, md: 600, lg: 820 };

const iconButtonStyle: CSSProperties = {
  border: 0,
  borderRadius: 8,
  background: 'transparent',
  color: 'var(--text-muted, #667085)',
  cursor: 'pointer',
  font: 'inherit',
  fontSize: 22,
  lineHeight: 1,
  padding: 6,
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  showCloseButton = true,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previousActiveElement = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();

    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
      previousActiveElement?.focus();
    };
  }, [open]);

  if (!open) return null;

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (closeOnBackdrop && event.target === event.currentTarget) onClose();
  }

  function keepFocusInside(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;

    const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable || focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      onMouseDown={handleBackdropClick}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'rgba(16, 24, 40, 0.62)',
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={keepFocusInside}
        style={{
          width: '100%',
          maxWidth: modalWidths[size],
          maxHeight: 'min(88vh, 920px)',
          overflow: 'auto',
          border: '1px solid var(--border, #e4e7ec)',
          borderRadius: 'var(--radius, 12px)',
          background: 'var(--surface, #fff)',
          color: 'var(--text, #101828)',
          boxShadow: '0 24px 48px rgba(16, 24, 40, 0.24)',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 16,
            padding: '20px 20px 14px',
          }}
        >
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: 19 }}>
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                style={{ margin: '6px 0 0', color: 'var(--text-muted, #667085)', fontSize: 14 }}
              >
                {description}
              </p>
            )}
          </div>
          {showCloseButton && (
            <button
              type="button"
              aria-label="Close dialog"
              onClick={onClose}
              style={iconButtonStyle}
            >
              ×
            </button>
          )}
        </header>

        <div style={{ padding: '6px 20px 20px' }}>{children}</div>

        {footer && (
          <footer
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              flexWrap: 'wrap',
              gap: 10,
              padding: '14px 20px 20px',
              borderTop: '1px solid var(--border, #e4e7ec)',
            }}
          >
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

export default Modal;
