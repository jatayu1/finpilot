import { Card } from '../components/Card';
import { useAuth } from '../context/AuthContext';

// Placeholder landing page for an ADMIN after login. No feature content yet — the real admin
// tools (advisor approvals, moderation, user management) are built in M5/M9. For now it just
// confirms who's signed in and offers a way to log out.
export default function AdminDashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-brand">
          Fin<span>Pilot</span>
        </div>
      </header>
      <main className="app-main">
        <Card title="Admin dashboard">
          <p className="muted">Signed in as {user?.email}.</p>
          <p className="muted">Your admin tools will appear here (coming in M5/M9).</p>
          <button
            onClick={logout}
            style={{
              marginTop: 'var(--space-3)',
              padding: 'var(--space-2) var(--space-3)',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text)',
              cursor: 'pointer',
              font: 'inherit',
            }}
          >
            Log out
          </button>
        </Card>
      </main>
    </div>
  );
}
