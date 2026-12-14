import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to="/" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await register(form);
      toast('Account created.', 'success');
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page auth">
      <form className="card auth-card" onSubmit={submit}>
        <h1>Create account</h1>
        <label>Name<input required value={form.name} onChange={set('name')} /></label>
        <label>Email<input type="email" required value={form.email} onChange={set('email')} /></label>
        <label>WhatsApp number
          <input placeholder="+919876543210" value={form.phone} onChange={set('phone')} pattern="^\+[1-9]\d{7,14}$" title="International format, e.g. +919876543210" />
          <span className="hint">With country code. In the sandbox it must be on your Meta test-recipient list.</span>
        </label>
        <label>Password<input type="password" required minLength={6} value={form.password} onChange={set('password')} /></label>
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="small">Have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}
