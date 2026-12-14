import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { USE_MOCK } from '../api';

// Optional: show reviewer credentials on the login page (set both on Vercel to enable).
const DEMO = { email: import.meta.env.VITE_DEMO_ADMIN_EMAIL || '', password: import.meta.env.VITE_DEMO_ADMIN_PASSWORD || '' };

export default function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: DEMO.email, password: DEMO.password }); // pre-filled when demo creds are set
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);

  // The free backend can take ~50s to wake up; tell the user instead of looking frozen.
  useEffect(() => {
    if (!busy) { setSlow(false); return undefined; }
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [busy]);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const u = await login(form.email, form.password);
      toast('Logged in. "Login" trigger fired.', 'success');
      navigate(u.is_admin ? '/admin' : '/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page auth">
      <form className="card auth-card" onSubmit={submit}>
        <h1>Log in</h1>
        <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Password<input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
        {error && <div className="alert alert-error">{error}</div>}
        {slow && <div className="alert alert-success small">Waking up the free server. The first login can take up to a minute…</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <div className="row-between small">
          <Link to="/forgot-password">Forgot password?</Link>
          <Link to="/register">Create account</Link>
        </div>
        {USE_MOCK && <p className="muted small">Mock admin: admin@demo.com / admin123</p>}
        {DEMO.email && (
          <div className="demo-creds">
            <strong>Demo admin</strong>: {DEMO.email} / {DEMO.password}{' '}
            <button type="button" className="btn btn-sm" onClick={() => setForm({ email: DEMO.email, password: DEMO.password })}>Fill in</button>
          </div>
        )}
        <p className="small muted">New here? Read <Link to="/help">how it works</Link>.</p>
      </form>
    </div>
  );
}
