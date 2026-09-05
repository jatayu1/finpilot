import type { CSSProperties, ReactNode } from 'react';

export type MediaPlaceholderVariant =
  'square' | 'portrait' | 'landscape' | 'empty-state' | 'avatar';

export interface MediaPlaceholderProps {
  variant?: MediaPlaceholderVariant;
  label?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  decorative?: boolean;
}

const variantStyles: Record<MediaPlaceholderVariant, CSSProperties> = {
  square: { aspectRatio: '1 / 1' },
  portrait: { aspectRatio: '4 / 5' },
  landscape: { aspectRatio: '16 / 9' },
  'empty-state': { minHeight: 180, aspectRatio: '16 / 7' },
  avatar: { width: 64, height: 64, borderRadius: '50%' },
};

export function MediaPlaceholder({
  variant = 'landscape',
  label = 'Image space',
  className,
  style,
  children,
  decorative = true,
}: MediaPlaceholderProps) {
  return (
    <div
      className={className}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : label}
      role={decorative ? undefined : 'img'}
      style={{
        ...variantStyles[variant],
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: variant === 'avatar' ? 64 : '100%',
        overflow: 'hidden',
        border: '1px dashed var(--border, #d0d5dd)',
        borderRadius: variant === 'avatar' ? '50%' : 'var(--radius, 12px)',
        background: 'linear-gradient(135deg, var(--surface-2, #f2f4f8), var(--surface, #fff))',
        color: 'var(--text-muted, #667085)',
        textAlign: 'center',
        gap: 8,
        padding: variant === 'avatar' ? 8 : 20,
        ...style,
      }}
    >
      {children ?? (
        <>
          <svg
            width={variant === 'avatar' ? 24 : 32}
            height={variant === 'avatar' ? 24 : 32}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="8.5" cy="9" r="1.5" />
            <path d="m4 17 4.5-4.5 3 3 2-2L20 20" />
          </svg>
          {variant !== 'avatar' && <span style={{ fontSize: 13 }}>{label}</span>}
        </>
      )}
    </div>
  );
}

export default MediaPlaceholder;
