import { useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card } from '../components/Card';

// Same local theme-token styles as Login (kept local so the page is self-contained).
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

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Client-side checks that MIRROR the server's §5 rules — purely for fast feedback.
  // NOT trusted: the server (RegisterDto + validate middleware) re-checks everything.
  function validate(): string | null {
    if (!/\S+@\S+\.\S+/.test(email)) return 'Please enter a valid email address.';
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
      return 'Password needs an uppercase letter, a lowercase letter, and a digit.';
    }
    if (!fullName.trim()) return 'Please enter your full name.';
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await register(email, password, fullName); // auto-logs in (stores token + sets user)
      navigate('/'); // the router sends each role to its own dashboard
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError(
        status === 409
          ? 'An account with this email already exists.'
          : 'Could not create your account. Please try again.',
      );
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
        <Card title="Create your account">
          <form onSubmit={handleSubmit}>
            <label style={field}>
              <span className="muted">Full name</span>
              <input
                style={input}
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
              />
            </label>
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
                autoComplete="new-password"
              />
            </label>

            {error && (
              <p className="badge badge-danger" style={{ marginBottom: 'var(--space-3)' }}>
                {error}
              </p>
            )}

            <button type="submit" style={button} disabled={isSubmitting}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </button>
          </form>
        </Card>
      </main>
    </div>
  );
}
