import { useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Card } from '../components/Card';
import loginArt from '../assets/finpilot-login.svg';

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
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="auth-split">
      {/* Left: branded illustration on its own light panel (reads in any theme) */}
      <div className="auth-visual">
        <div className="auth-visual-inner">
          <img src={loginArt} alt="" className="auth-visual-img" />
          <p className="auth-visual-tagline">Your money, on autopilot.</p>
        </div>
      </div>

      {/* Right: the sign-in form */}
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="app-brand" style={{ fontSize: 22, marginBottom: 'var(--space-5)' }}>
            Fin<span>Pilot</span>
          </div>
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
                <div style={{ position: 'relative' }}>
                  <input
                    style={{ ...input, width: '100%', paddingRight: 44 }}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      top: '50%',
                      right: 'var(--space-3)',
                      transform: 'translateY(-50%)',
                      display: 'flex',
                      alignItems: 'center',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    {!showPassword ? (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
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
            <p className="muted" style={{ marginTop: 'var(--space-3)' }}>
              Don't have an account? <Link to="/register">Register</Link>
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
