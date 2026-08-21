import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LockKeyhole, ShieldCheck, Terminal } from 'lucide-react';

import { login } from '../api/auth';
import { useAuth } from '../auth/AuthContext';

export default function Login() {
  const { user, loginUser } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setSubmitting(true);

    try {
      const response = await login(email, password);

      const data = response.data;

      const token = data.token;
      const userData = data.user;

      if (!token || !userData) {
        throw new Error('Invalid authentication response.');
      }

      loginUser(token, userData);
    } catch (err) {
      const message =
        err.response?.data?.error ||
        'Authentication failed. Check your credentials.';

      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-grid" />

      <main className="login-container">
        <div className="login-brand">
          <div className="login-brand-icon">
            <ShieldCheck size={25} />
          </div>

          <div>
            <div className="login-brand-title">
              FORENSIC // CORE
            </div>

            <div className="login-brand-subtitle">
              EVIDENCE MANAGEMENT SYSTEM
            </div>
          </div>
        </div>

        <div className="login-terminal">
          <div className="terminal-heading">
            <Terminal size={16} />
            <span>SECURE AUTHENTICATION</span>
          </div>

          <form onSubmit={handleSubmit}>
            <label>
              EMAIL
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="investigator@agency.gov"
                autoComplete="username"
                required
              />
            </label>

            <label>
              PASSWORD
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </label>

            {error && (
              <div className="login-error">
                <LockKeyhole size={14} />
                {error}
              </div>
            )}

            <button
              type="submit"
              className="authenticate-button"
              disabled={submitting}
            >
              {submitting ? 'AUTHENTICATING...' : 'AUTHENTICATE'}
            </button>
          </form>
        </div>

        <div className="login-footer">
          <span>LOCKED SESSION</span>
          <span>•</span>
          <span>ROLE VERIFIED</span>
        </div>

        <div className="login-system-status">
          <span className="status-dot" />
          SYSTEM READY
        </div>
      </main>
    </div>
  );
}
