import { useEffect, useState } from 'react';
import api from './services/api';
import { Card } from './components/Card';

// M0 end-to-end proof: the app shell + a panel that calls GET /api/health.
// The theme (index.css tokens) and this layout are the reusable base for the real UI.

type Health =
  | { state: 'loading' }
  | { state: 'ok'; time: string }
  | { state: 'error'; message: string };

function HealthPanel() {
  const [health, setHealth] = useState<Health>({ state: 'loading' });

  useEffect(() => {
    // The API returns the standard envelope { success, data: { status, time } },
    // and axios wraps that in res.data — so the payload we want is res.data.data.
    api
      .get('/health')
      .then((res) => setHealth({ state: 'ok', time: res.data.data.time }))
      .catch((err) =>
        setHealth({ state: 'error', message: err?.message ?? 'Could not reach the API' }),
      );
  }, []);

  return (
    <Card title="Backend health">
      {health.state === 'loading' && (
        <span className="badge badge-muted">
          <span className="dot" /> Checking…
        </span>
      )}
      {health.state === 'ok' && (
        <>
          <span className="badge badge-success">
            <span className="dot" /> API is up
          </span>
          <p className="muted" style={{ marginTop: 'var(--space-3)' }}>
            Server responded at {new Date(health.time).toLocaleString()}.
          </p>
        </>
      )}
      {health.state === 'error' && (
        <>
          <span className="badge badge-danger">
            <span className="dot" /> API unreachable
          </span>
          <p className="muted" style={{ marginTop: 'var(--space-3)' }}>{health.message}</p>
        </>
      )}
    </Card>
  );
}

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <div className="app-brand">
          Fin<span>Pilot</span>
        </div>
      </header>
      <main className="app-main">
        <HealthPanel />
      </main>
    </div>
  );
}
