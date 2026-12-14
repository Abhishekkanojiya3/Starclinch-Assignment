import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await api.requestPasswordReset(email);
      setMsg(r?.detail || 'If that email exists, a reset link was sent.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page auth">
      <form className="card auth-card" onSubmit={submit}>
        <h1>Reset password</h1>
        <p className="muted small">Fires the <code>password_reset</code> trigger for this user.</p>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {msg && <div className="alert alert-success">{msg}</div>}
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-primary" disabled={busy}>Send reset link</button>
        <Link to="/login" className="small">Back to log in</Link>
      </form>
    </div>
  );
}
