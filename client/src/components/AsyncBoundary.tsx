import type { CSSProperties, ReactNode } from 'react';
import emptyStateArt from '../assets/images/empty-state.svg';
import { getApiErrorMessage } from '../services/http';
import { StaticArtwork } from './StaticArtwork';

export interface AsyncBoundaryProps {
  loading: boolean;
  error?: unknown;
  isEmpty?: boolean;
  children: ReactNode;
  loadingLabel?: string;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyAction?: ReactNode;
  emptyMedia?: ReactNode | false;
  onRetry?: () => void;
  minHeight?: number;
}

const stateStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  padding: 24,
  textAlign: 'center',
  color: 'var(--text-muted, #667085)',
};

const retryStyle: CSSProperties = {
  border: '1px solid var(--border, #d0d5dd)',
  borderRadius: 'var(--radius-sm, 8px)',
  background: 'var(--surface, #fff)',
  color: 'var(--text, #101828)',
  padding: '8px 14px',
  cursor: 'pointer',
  font: 'inherit',
};

export function AsyncBoundary({
  loading,
  error,
  isEmpty = false,
  children,
  loadingLabel = 'Loading…',
  emptyTitle = 'Nothing here yet',
  emptyMessage,
  emptyAction,
  emptyMedia,
  onRetry,
  minHeight = 160,
}: AsyncBoundaryProps) {
  if (loading) {
    return (
      <div role="status" aria-live="polite" style={{ ...stateStyle, minHeight }}>
        <span
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            border: '3px solid var(--border, #e4e7ec)',
            borderTopColor: 'var(--primary, #4f46e5)',
          }}
        />
        <span>{loadingLabel}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" style={{ ...stateStyle, minHeight }}>
        <strong style={{ color: 'var(--danger, #f04438)' }}>Could not load this content</strong>
        <span>{getApiErrorMessage(error)}</span>
        {onRetry && (
          <button type="button" onClick={onRetry} style={retryStyle}>
            Try again
          </button>
        )}
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div style={{ ...stateStyle, minHeight }}>
        {emptyMedia === undefined ? (
          <StaticArtwork src={emptyStateArt} variant="empty" />
        ) : (
          emptyMedia
        )}
        <strong style={{ color: 'var(--text, #101828)' }}>{emptyTitle}</strong>
        {emptyMessage && <span>{emptyMessage}</span>}
        {emptyAction}
      </div>
    );
  }

  return <>{children}</>;
}

export default AsyncBoundary;
