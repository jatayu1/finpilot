import type { HTMLAttributes } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: string;
  label?: string;
  tone?: StatusTone;
}

const statusTones: Record<string, StatusTone> = {
  ACTIVE: 'success',
  APPROVED: 'success',
  ACHIEVED: 'success',
  COMPLETED: 'success',
  RESOLVED: 'success',
  SIMULATED_PAID: 'success',
  OK: 'success',
  PENDING: 'warning',
  REQUESTED: 'warning',
  OPEN: 'warning',
  INVESTIGATING: 'warning',
  SCHEDULED: 'warning',
  NEAR: 'warning',
  REJECTED: 'danger',
  SUSPENDED: 'danger',
  OVER: 'danger',
  FAILED_SIM: 'danger',
  ENDED: 'neutral',
  DISMISSED: 'neutral',
  ARCHIVED: 'neutral',
  REFUNDED_SIM: 'neutral',
};

const toneStyles: Record<StatusTone, { color: string; background: string; border: string }> = {
  success: { color: '#067647', background: '#ecfdf3', border: '#abefc6' },
  warning: { color: '#93370d', background: '#fffaeb', border: '#fedf89' },
  danger: { color: '#b42318', background: '#fef3f2', border: '#fecdca' },
  neutral: { color: '#475467', background: '#f2f4f7', border: '#e4e7ec' },
  info: { color: '#3538cd', background: '#eef4ff', border: '#c7d7fe' },
};

export function StatusBadge({ status, label, tone, style, ...spanProps }: StatusBadgeProps) {
  const selectedTone = tone ?? statusTones[status.toUpperCase()] ?? 'info';
  const colors = toneStyles[selectedTone];
  const displayLabel = label ?? status.replaceAll('_', ' ').toLowerCase();

  return (
    <span
      {...spanProps}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '3px 9px',
        borderRadius: 999,
        border: `1px solid ${colors.border}`,
        color: colors.color,
        background: colors.background,
        fontSize: 12,
        fontWeight: 700,
        textTransform: 'capitalize',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }}
      />
      {displayLabel}
    </span>
  );
}

export default StatusBadge;
