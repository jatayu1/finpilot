import type { ReactNode } from 'react';

// Reusable card container — used across the app (dashboards, forms, panels).
// Styling lives in index.css (.card / .card-title), so it inherits the theme.
export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="card">
      {title && <h2 className="card-title">{title}</h2>}
      {children}
    </section>
  );
}
