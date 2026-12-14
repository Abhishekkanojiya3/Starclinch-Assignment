import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { ChannelIcon, StatusPill } from '../components/bits';

export default function LogsPage() {
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.listLogs().then((l) => { setLogs(l); setError(''); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="page page-wide">
      <div className="row-between">
        <div>
          <h1>Delivery logs</h1>
          <p className="muted">Every send attempt, from real triggers and test sends.</p>
        </div>
        <button className="btn" onClick={load}>↻ Refresh</button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {logs && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>Trigger</th><th>Channel</th><th>To</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              {logs.length === 0 && <tr><td colSpan={6} className="muted center">Nothing sent yet.</td></tr>}
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="small nowrap">{new Date(l.created_at).toLocaleString()}</td>
                  <td><code className="small">{l.trigger_key}</code>{l.is_test && <StatusPill>test</StatusPill>}</td>
                  <td><ChannelIcon channel={l.channel} /> {l.channel}</td>
                  <td className="small mono wrap">{l.recipient || '—'}</td>
                  <td><StatusPill tone={l.status === 'sent' ? 'ok' : l.status === 'failed' ? 'bad' : 'warn'}>{l.status}</StatusPill></td>
                  <td className="small">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
