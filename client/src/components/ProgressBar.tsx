import type { CSSProperties } from 'react';

export interface ProgressBarProps {
  percent: number;
  label?: string;
  showValue?: boolean;
  tone?: 'brand' | 'success' | 'warning' | 'danger';
  className?: string;
  style?: CSSProperties;
}

const toneColors = {
  brand: 'var(--primary, #4f46e5)',
  success: 'var(--success, #12b76a)',
  warning: '#f79009',
  danger: 'var(--danger, #f04438)',
};

export function ProgressBar({
  percent,
  label,
  showValue = true,
  tone = 'brand',
  className,
  style,
}: ProgressBarProps) {
  const boundedPercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const valueLabel = `${Math.round(boundedPercent)}%`;

  return (
    <div className={className} style={{ display: 'grid', gap: 7, ...style }}>
      {(label || showValue) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
          {label && <span style={{ color: 'var(--text-muted, #667085)' }}>{label}</span>}
          {showValue && <strong style={{ color: 'var(--text, #101828)' }}>{valueLabel}</strong>}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(boundedPercent)}
        style={{
          width: '100%',
          height: 8,
          overflow: 'hidden',
          borderRadius: 999,
          background: 'var(--surface-2, #f2f4f8)',
        }}
      >
        <div
          style={{
            width: `${boundedPercent}%`,
            height: '100%',
            borderRadius: 'inherit',
            background: toneColors[tone],
            transition: 'width 180ms ease',
          }}
        />
      </div>
    </div>
  );
}

export default ProgressBar;
