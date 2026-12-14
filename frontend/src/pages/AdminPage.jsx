import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { DEFAULT_VARIABLES } from '../api/render';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CHANNELS, ChannelIcon, Modal, StatusPill, Toggle } from '../components/bits';
import TemplateEditor from '../components/TemplateEditor';

const WA_TONE = { APPROVED: 'ok', PENDING: 'warn', REJECTED: 'bad', PAUSED: 'warn', DISABLED: 'bad' };

function snippet(tpl) {
  const text = tpl.channel === 'email' ? tpl.subject : tpl.channel === 'webpush' ? tpl.title : tpl.body;
  return text?.length > 48 ? `${text.slice(0, 48)}…` : text;
}

function TemplateCell({ trigger, channel, template, onCreate, onEdit, onToggle, onTest, onSync, busy }) {
  if (!template) {
    return (
      <td className="cell cell-empty">
        <button className="btn btn-dashed" onClick={onCreate}>+ Create template</button>
      </td>
    );
  }
  const waNotReady = channel === 'whatsapp' && template.status !== 'APPROVED';
  return (
    <td className={`cell ${template.enabled ? '' : 'cell-off'}`}>
      <div className="cell-top">
        <Toggle checked={template.enabled} onChange={onToggle} disabled={busy} label={`${trigger.name} ${channel} on/off`} />
        <span className="small">{template.enabled ? 'On' : 'Off'}</span>
        {channel === 'whatsapp' && <StatusPill tone={WA_TONE[template.status] || 'neutral'}>{template.status}</StatusPill>}
        {channel === 'whatsapp' && template.category && <StatusPill>{template.category}</StatusPill>}
      </div>
      <div className="cell-text" title={snippet(template)}>{snippet(template)}</div>
      {channel === 'whatsapp' && template.status === 'REJECTED' && template.rejected_reason && (
        <div className="hint bad-text">{template.rejected_reason}</div>
      )}
      <div className="cell-actions">
        <button className="btn btn-sm" onClick={onEdit}>Edit</button>
        <button className="btn btn-sm" onClick={onTest} disabled={busy} title={waNotReady ? 'Not approved yet: sends as plain text (needs a message from your phone to the test number in the last 24h)' : 'Send a test'}>Test</button>
        {channel === 'whatsapp' && (
          <button className="btn btn-sm" onClick={onSync} disabled={busy}>Sync</button>
        )}
      </div>
    </td>
  );
}

function TestModal({ template, trigger, user, onClose }) {
  const toast = useToast();
  // Web Push: empty = backend targets all of this admin's subscribed browsers (OneSignal external_id).
  const defaults = { whatsapp: user.phone || '', email: user.email, webpush: '' };
  const isPush = template.channel === 'webpush';
  const [to, setTo] = useState(defaults[template.channel]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setResult(null);
    try {
      const r = await api.testTemplate(template.id, to || undefined);
      setResult({ ok: true, text: r?.detail || 'Sent' });
      toast('Test sent', 'success');
    } catch (err) {
      setResult({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const label = { whatsapp: 'Phone number (must be a Meta test recipient)', email: 'Email address', webpush: 'OneSignal subscription ID' }[template.channel];
  return (
    <Modal title={`Test send · ${trigger.name}`} onClose={onClose}>
      <form className="stack" onSubmit={send}>
        <p className="small muted"><ChannelIcon channel={template.channel} /> Sends this template with your profile as sample data.</p>
        {isPush ? (
          <>
            {user.push_subscription_id ? (
              <div className="alert alert-success">Will pop up in the browser(s) where you clicked <strong>Enable notifications</strong>.</div>
            ) : (
              <div className="alert alert-error">
                You haven't enabled notifications yet. Go to <Link to="/" onClick={onClose}>Home</Link> → <strong>Enable notifications</strong> → Allow, then come back and test.
              </div>
            )}
            <details>
              <summary className="small muted">Advanced: send to a specific OneSignal subscription ID</summary>
              <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Leave empty to use your own browsers" />
            </details>
          </>
        ) : (
          <label>{label}
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder={template.channel === 'whatsapp' ? '+919876543210' : ''} />
            {template.channel === 'whatsapp' && !to && <span className="hint">Add your number on Home, or type it here.</span>}
          </label>
        )}
        {template.channel === 'whatsapp' && template.status !== 'APPROVED' && (
          <div className="alert alert-error small">
            Not approved by Meta yet, so this goes as <strong>plain text</strong>. WhatsApp only delivers it if this number
            sent any message (e.g. "hi") to the test number in the last 24 hours.
          </div>
        )}
        {result && <div className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`}>{result.text}</div>}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send test'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TriggerModal({ trigger, onSave, onClose }) {
  const [form, setForm] = useState(trigger || { key: '', name: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await onSave(form); } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <Modal title={trigger ? 'Edit trigger' : 'Add trigger'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Order placed" /></label>
        <label>Key
          <input
            required
            disabled={!!trigger}
            value={form.key}
            onChange={(e) => setForm({ ...form, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })}
            placeholder="order_placed"
          />
          <span className="hint">The website code fires this key. It cannot change later.</span>
        </label>
        <label>When it fires<input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="User completes a purchase" /></label>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

export default function AdminPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [triggers, setTriggers] = useState(null);
  const [variables, setVariables] = useState(DEFAULT_VARIABLES);
  const [editing, setEditing] = useState(null); // { trigger, channel, template }
  const [testing, setTesting] = useState(null); // { trigger, template }
  const [triggerModal, setTriggerModal] = useState(null); // {} for new, trigger for edit
  const [busyId, setBusyId] = useState(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      setTriggers(await api.listTriggers());
      setLoadError('');
    } catch (e) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
    api.listVariables().then((v) => v?.length && setVariables(v)).catch(() => {});
  }, [load]);

  const withBusy = async (id, fn) => {
    setBusyId(id);
    try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { setBusyId(null); }
  };

  const saveTemplate = async (data) => {
    if (editing.template) await api.updateTemplate(editing.template.id, data);
    else await api.createTemplate(data);
    toast(editing.channel === 'whatsapp' && !editing.template ? 'Saved and submitted to Meta for approval. Click Sync to check status.' : 'Template saved', 'success');
    setEditing(null);
    load();
  };

  const deleteTemplate = async () => {
    if (!window.confirm('Delete this template?')) return;
    await withBusy(editing.template.id, () => api.deleteTemplate(editing.template.id));
    setEditing(null);
    load();
  };

  const toggle = (tpl, enabled) => withBusy(tpl.id, async () => {
    await api.updateTemplate(tpl.id, { enabled });
    toast(`${tpl.channel} turned ${enabled ? 'on' : 'off'}`, 'info');
    await load();
  });

  const sync = (tpl) => withBusy(tpl.id, async () => {
    const t = await api.syncTemplate(tpl.id);
    toast(`Meta status: ${t.status}`, t.status === 'APPROVED' ? 'success' : 'info');
    await load();
  });

  const saveTrigger = async (form) => {
    if (form.id) await api.updateTrigger(form.id, { name: form.name, description: form.description });
    else await api.createTrigger(form);
    setTriggerModal(null);
    toast('Trigger saved', 'success');
    load();
  };

  const deleteTrigger = (t) => {
    if (!window.confirm(`Delete trigger "${t.name}" and all its templates?`)) return;
    withBusy(`t${t.id}`, async () => { await api.deleteTrigger(t.id); await load(); });
  };

  const runInactivity = () => withBusy('inactive', async () => {
    const r = await api.runInactivityCheck();
    toast(r?.detail || 'Inactivity check done', 'success');
  });

  return (
    <div className="page page-wide">
      <div className="row-between">
        <div>
          <h1>Notification Settings</h1>
          <p className="muted">Each row is a trigger, each column a channel. Every cell is one template.</p>
        </div>
        <div className="row-end">
          <button className="btn" onClick={runInactivity} disabled={busyId === 'inactive'} title="Normally runs on a schedule. Click to run it now.">
            ⏱ Run inactivity check
          </button>
          <button className="btn btn-primary" onClick={() => setTriggerModal({})}>+ Add trigger</button>
        </div>
      </div>

      {loadError && <div className="alert alert-error">Could not load triggers: {loadError}</div>}
      {!triggers && !loadError && <p className="muted">Loading…</p>}

      {triggers && (
        <div className="table-wrap">
          <table className="table matrix">
            <thead>
              <tr>
                <th>Trigger</th>
                {CHANNELS.map((c) => <th key={c.key}><ChannelIcon channel={c.key} /> {c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {triggers.length === 0 && (
                <tr><td colSpan={4} className="muted center">No triggers yet. Add one.</td></tr>
              )}
              {triggers.map((t) => (
                <tr key={t.id} className={t.is_active ? '' : 'row-off'}>
                  <td className="trigger-cell">
                    <div className="row-between">
                      <strong>{t.name}</strong>
                      <Toggle
                        checked={t.is_active}
                        label={`Trigger ${t.name} on/off`}
                        disabled={busyId === `t${t.id}`}
                        onChange={(v) => withBusy(`t${t.id}`, async () => { await api.updateTrigger(t.id, { is_active: v }); await load(); })}
                      />
                    </div>
                    <code className="small">{t.key}</code>
                    <div className="muted small">{t.description}</div>
                    <div className="cell-actions">
                      <button className="btn btn-sm btn-ghost" onClick={() => setTriggerModal(t)}>Rename</button>
                      <button className="btn btn-sm btn-ghost danger-text" onClick={() => deleteTrigger(t)}>Delete</button>
                    </div>
                  </td>
                  {CHANNELS.map(({ key }) => {
                    const tpl = t.templates?.[key];
                    return (
                      <TemplateCell
                        key={key}
                        trigger={t}
                        channel={key}
                        template={tpl}
                        busy={tpl && busyId === tpl.id}
                        onCreate={() => setEditing({ trigger: t, channel: key, template: null })}
                        onEdit={() => setEditing({ trigger: t, channel: key, template: tpl })}
                        onToggle={(v) => toggle(tpl, v)}
                        onTest={() => setTesting({ trigger: t, template: tpl })}
                        onSync={() => sync(tpl)}
                      />
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="hint">A trigger sends on a channel only when the trigger is on, that cell has a template, and its toggle is on. WhatsApp also needs the template APPROVED by Meta.</p>

      {editing && (
        <TemplateEditor
          {...editing}
          variables={variables}
          onSave={saveTemplate}
          onDelete={deleteTemplate}
          onClose={() => setEditing(null)}
        />
      )}
      {testing && <TestModal {...testing} user={user} onClose={() => setTesting(null)} />}
      {triggerModal && <TriggerModal trigger={triggerModal.id ? triggerModal : null} onSave={saveTrigger} onClose={() => setTriggerModal(null)} />}
    </div>
  );
}
