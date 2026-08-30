import { useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card } from '../components/Card';

// Small inline styles reusing the theme tokens (kept local so this page is self-contained).
const field: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  marginBottom: 'var(--space-3)',
};
const input: CSSProperties = {
  padding: 'var(--space-3)',
  borderRadius: 'var(--radius)',
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  color: 'var(--text)',
  font: 'inherit',
};
const button: CSSProperties = {
  width: '100%',
  padding: 'var(--space-3)',
  borderRadius: 'var(--radius)',
  border: 'none',
  background: 'var(--primary)',
  color: '#fff',
  font: 'inherit',
  cursor: 'pointer',
  marginTop: 'var(--space-3)',
};

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email, password); // stores the token + sets the user (in AuthContext)
      navigate('/'); // the router sends each role to its own dashboard
    } catch {
      // The API returns 401 "Invalid email or password." for bad credentials.
      setError('Invalid email or password.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-brand">
          Fin<span>Pilot</span>
        </div>
      </header>
      <main className="app-main">
        <Card title="Sign in">
          <form onSubmit={handleSubmit}>
            <label style={field}>
              <span className="muted">Email</span>
              <input
                style={input}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </label>
            <label style={field}>
              <span className="muted">Password</span>
              <input
                style={input}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
            </label>

            {error && (
              <p className="badge badge-danger" style={{ marginBottom: 'var(--space-3)' }}>
                {error}
              </p>
            )}

            <button type="submit" style={button} disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </Card>
      </main>
    </div>
  );
}
