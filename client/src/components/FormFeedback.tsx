import type { CSSProperties, ReactNode } from 'react';

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  style?: CSSProperties;
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required = false,
  children,
  style,
}: FormFieldProps) {
  return (
    <div style={{ display: 'grid', minWidth: 0, alignContent: 'start', gap: 6, ...style }}>
      <label htmlFor={htmlFor} style={{ color: 'var(--text, #101828)', fontWeight: 600 }}>
        {label}
        {required && (
          <span aria-hidden="true" style={{ color: 'var(--danger, #f04438)' }}>
            {' '}
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && <small style={{ color: 'var(--text-muted, #667085)' }}>{hint}</small>}
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <small role="alert" style={{ color: 'var(--danger, #f04438)', fontWeight: 550 }}>
      {children}
    </small>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      style={{
        padding: '10px 12px',
        border: '1px solid #fecdca',
        borderRadius: 'var(--radius-sm, 8px)',
        background: 'var(--danger-bg, #fef3f2)',
        color: 'var(--danger, #b42318)',
        fontSize: 14,
      }}
    >
      {children}
    </div>
  );
}
