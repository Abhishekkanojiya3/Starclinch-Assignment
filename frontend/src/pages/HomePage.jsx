import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ONESIGNAL_ENABLED, linkPushUser, onSubscriptionId, pushDebugInfo, pushPermission, subscribePush } from '../push';
import { ChannelIcon, StatusPill } from '../components/bits';

// Triggers that real site actions already fire; the rest get a "simulate" button.
const FIRED_BY_ACTIONS = {
  login: 'Fires when you log in',
  logout: 'Fires when you click "Log out"',
  password_reset: 'Fires from "Forgot password?"',
};

export default function HomePage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [phone, setPhone] = useState(user.phone || '');
  const [savingPhone, setSavingPhone] = useState(false);
  const [perm, setPerm] = useState(pushPermission());
  const [subscribing, setSubscribing] = useState(false);
  const [triggers, setTriggers] = useState([]);
  const [lastRun, setLastRun] = useState(null);
  const [firing, setFiring] = useState('');
  const [osInfo, setOsInfo] = useState(null);
  const savedId = useRef(user.push_subscription_id);

  useEffect(() => {
    api.listEventTriggers().then(setTriggers).catch((e) => toast(e.message, 'error'));
  }, [toast]);

  const refreshOsInfo = () => { if (ONESIGNAL_ENABLED) pushDebugInfo().then(setOsInfo); };

  // OneSignal may hand out the subscription id seconds (or a reload) after "Allow": save it whenever it shows up.
  useEffect(() => {
    refreshOsInfo();
    return onSubscriptionId(async (id) => {
      refreshOsInfo();
      if (id === savedId.current) return;
      savedId.current = id;
      try {
        await linkPushUser(user);
        setUser(await api.updateMe({ push_subscription_id: id }));
        setPerm(pushPermission());
        toast('Browser notifications enabled', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const savePhone = async (e) => {
    e.preventDefault();
    setSavingPhone(true);
    try {
      setUser(await api.updateMe({ phone }));
      toast('Phone saved', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingPhone(false);
    }
  };

  const enablePush = async () => {
    setSubscribing(true);
    try {
      const id = await subscribePush();
      await linkPushUser(user); // tie this browser to our user id (OneSignal external_id)
      if (id) {
        if (id !== savedId.current) {
          savedId.current = id;
          setUser(await api.updateMe({ push_subscription_id: id }));
        }
        toast('Browser notifications enabled', 'success');
      } else {
        toast('Permission granted. OneSignal is still registering this browser; it will save automatically. Reload in a few seconds if it doesn\'t.', 'info');
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setPerm(pushPermission());
      setSubscribing(false);
      refreshOsInfo();
    }
  };

  const fire = async (t) => {
    setFiring(t.key);
    try {
      const r = await api.fireEvent(t.key);
      setLastRun({ trigger: t.name, results: r.results || [] });
      if (!r.results?.length) toast(`"${t.name}" fired, but no channel is enabled for it.`, 'info');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setFiring('');
    }
  };

  const pushOn = perm === 'granted' && user.push_subscription_id && !user.push_subscription_id.startsWith('local-');

  return (
    <div className="page">
      <h1>Welcome, {user.name || user.email}</h1>
      <p className="muted">This is the website side. Things you do here fire triggers, and the backend sends the matching WhatsApp, email and Web Push templates.</p>

      <div className="grid-3">
        <section className="card">
          <h3><ChannelIcon channel="email" /> Email</h3>
          <p className="muted small">Notifications go to</p>
          <p><strong>{user.email}</strong></p>
        </section>

        <section className="card">
          <h3><ChannelIcon channel="whatsapp" /> WhatsApp</h3>
          <form onSubmit={savePhone} className="stack">
            <input placeholder="+919876543210" value={phone} onChange={(e) => setPhone(e.target.value)} pattern="^\+[1-9]\d{7,14}$" title="International format, e.g. +919876543210" />
            <button className="btn" disabled={savingPhone || phone === (user.phone || '')}>Save number</button>
          </form>
        </section>

        <section className="card">
          <h3><ChannelIcon channel="webpush" /> Web Push</h3>
          {perm === 'unsupported' ? (
            <p className="muted small">This browser does not support notifications.</p>
          ) : perm === 'denied' ? (
            <p className="alert alert-error small">Blocked. Allow notifications for this site in browser settings, then reload.</p>
          ) : pushOn ? (
            <>
              <StatusPill tone="ok">Subscribed</StatusPill>
              <p className="muted small mono wrap">{user.push_subscription_id}</p>
            </>
          ) : (
            <button className="btn btn-primary" onClick={enablePush} disabled={subscribing}>
              {subscribing ? 'Waiting for permission…' : 'Enable notifications'}
            </button>
          )}
          {!ONESIGNAL_ENABLED && <p className="hint">OneSignal app ID not set: using the plain browser API.</p>}
          {osInfo && (
            <details className="hint">
              <summary>Push diagnostics</summary>
              <p className="mono wrap">
              {osInfo.error
                ? `OneSignal error: ${osInfo.error}`
                : `OneSignal: permission ${osInfo.permission}, opted-in ${String(osInfo.optedIn)}, subscription ${osInfo.subscriptionId?.startsWith('local-') ? 'NOT CONFIRMED by OneSignal (' + osInfo.subscriptionId + ')' : osInfo.subscriptionId || 'none yet'}, linked to user ${osInfo.externalId || 'no'} | Chrome: service worker ${osInfo.sw}, push endpoint ${osInfo.push || 'n/a'}`}
              </p>
            </details>
          )}
        </section>
      </div>

      <section className="card">
        <h3>Fire a trigger</h3>
        <p className="muted small">Login, logout and password reset fire from the real actions. Use these buttons for the rest (e.g. place a demo order).</p>
        <div className="trigger-list">
          {triggers.map((t) => (
            <div key={t.key} className="trigger-item">
              <div>
                <strong>{t.name}</strong> <code className="small">{t.key}</code>
                <div className="muted small">{FIRED_BY_ACTIONS[t.key] || t.description}</div>
              </div>
              <button className="btn" onClick={() => fire(t)} disabled={!!firing}>
                {firing === t.key ? 'Sending…' : t.key === 'order_placed' ? '🛒 Place demo order' : 'Fire now'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {lastRun && (
        <section className="card">
          <h3>Result: {lastRun.trigger}</h3>
          {lastRun.results.length === 0 ? (
            <p className="muted">No enabled templates for this trigger.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Channel</th><th>Status</th><th>Detail</th></tr></thead>
              <tbody>
                {lastRun.results.map((r, i) => (
                  <tr key={i}>
                    <td><ChannelIcon channel={r.channel} /> {r.channel}</td>
                    <td><StatusPill tone={r.status === 'sent' ? 'ok' : r.status === 'failed' ? 'bad' : 'warn'}>{r.status}</StatusPill></td>
                    <td className="small">{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
