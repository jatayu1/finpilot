import type { CSSProperties, ReactNode } from 'react';

export interface StatCardProps {
  label: string;
  value: ReactNode;
  supportingText?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'positive' | 'negative' | 'brand';
  className?: string;
  style?: CSSProperties;
}

const toneColors = {
  default: 'var(--text, #101828)',
  positive: 'var(--success, #12b76a)',
  negative: 'var(--danger, #f04438)',
  brand: 'var(--primary, #4f46e5)',
};

export function StatCard({
  label,
  value,
  supportingText,
  icon,
  tone = 'default',
  className,
  style,
}: StatCardProps) {
  return (
    <section
      className={className}
      style={{
        display: 'grid',
        gap: 8,
        minWidth: 0,
        padding: 20,
        border: '1px solid var(--border, #e4e7ec)',
        borderRadius: 'var(--radius, 12px)',
        background: 'var(--surface, #fff)',
        boxShadow: 'var(--shadow, 0 1px 3px rgba(16, 24, 40, .1))',
        ...style,
      }}
    >
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      >
        <span style={{ color: 'var(--text-muted, #667085)', fontSize: 13, fontWeight: 600 }}>
          {label}
        </span>
        {icon && <span style={{ color: toneColors[tone] }}>{icon}</span>}
      </div>
      <div style={{ color: toneColors[tone], fontSize: 26, fontWeight: 750, lineHeight: 1.2 }}>
        {value}
      </div>
      {supportingText && (
        <div style={{ color: 'var(--text-muted, #667085)', fontSize: 13 }}>{supportingText}</div>
      )}
    </section>
  );
}

export default StatCard;
