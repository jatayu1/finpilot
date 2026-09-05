import type { CSSProperties } from 'react';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  siblingCount?: number;
  className?: string;
}

const pageButtonStyle: CSSProperties = {
  minWidth: 36,
  height: 36,
  padding: '0 10px',
  border: '1px solid var(--border, #d0d5dd)',
  borderRadius: 'var(--radius-sm, 8px)',
  background: 'var(--surface, #fff)',
  color: 'var(--text, #101828)',
  cursor: 'pointer',
  font: 'inherit',
};

function pageWindow(page: number, totalPages: number, siblingCount: number): number[] {
  const first = Math.max(1, page - siblingCount);
  const last = Math.min(totalPages, page + siblingCount);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  disabled = false,
  siblingCount = 2,
  className,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const currentPage = Math.min(totalPages, Math.max(1, page));
  const pages = pageWindow(currentPage, totalPages, siblingCount);

  if (totalPages <= 1) return null;

  const goTo = (nextPage: number) => {
    if (!disabled && nextPage !== currentPage && nextPage >= 1 && nextPage <= totalPages) {
      onPageChange(nextPage);
    }
  };

  return (
    <nav
      className={className}
      aria-label="Pagination"
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
    >
      <span style={{ color: 'var(--text-muted, #667085)', fontSize: 13 }}>
        Page {currentPage} of {totalPages} · {total} items
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          aria-label="Previous page"
          disabled={disabled || currentPage === 1}
          onClick={() => goTo(currentPage - 1)}
          style={{ ...pageButtonStyle, opacity: disabled || currentPage === 1 ? 0.45 : 1 }}
        >
          ‹
        </button>

        {pages[0] > 1 && (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={() => goTo(1)}
              style={pageButtonStyle}
            >
              1
            </button>
            {pages[0] > 2 && <span aria-hidden="true">…</span>}
          </>
        )}

        {pages.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            aria-label={`Page ${pageNumber}`}
            aria-current={pageNumber === currentPage ? 'page' : undefined}
            disabled={disabled}
            onClick={() => goTo(pageNumber)}
            style={{
              ...pageButtonStyle,
              borderColor:
                pageNumber === currentPage ? 'var(--primary, #4f46e5)' : 'var(--border, #d0d5dd)',
              background:
                pageNumber === currentPage ? 'var(--primary, #4f46e5)' : 'var(--surface, #fff)',
              color: pageNumber === currentPage ? '#fff' : 'var(--text, #101828)',
            }}
          >
            {pageNumber}
          </button>
        ))}

        {pages[pages.length - 1] < totalPages && (
          <>
            {pages[pages.length - 1] < totalPages - 1 && <span aria-hidden="true">…</span>}
            <button
              type="button"
              disabled={disabled}
              onClick={() => goTo(totalPages)}
              style={pageButtonStyle}
            >
              {totalPages}
            </button>
          </>
        )}

        <button
          type="button"
          aria-label="Next page"
          disabled={disabled || currentPage === totalPages}
          onClick={() => goTo(currentPage + 1)}
          style={{
            ...pageButtonStyle,
            opacity: disabled || currentPage === totalPages ? 0.45 : 1,
          }}
        >
          ›
        </button>
      </div>
    </nav>
  );
}

export default Pagination;
