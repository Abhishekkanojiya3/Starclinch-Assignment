import { useMemo, useRef, useState } from 'react';
import { Modal, Toggle } from './bits';
import { exampleContext, positionsIn, renderTemplate } from '../api/render';

const LANGS = [['en_US', 'English (US)'], ['en', 'English'], ['en_GB', 'English (UK)'], ['hi', 'Hindi']];
const CHANNEL_TITLE = { whatsapp: 'WhatsApp', email: 'Email', webpush: 'Web Push' };

function blank(channel, trigger) {
  const base = { trigger: trigger.id, channel, enabled: true };
  if (channel === 'whatsapp') {
    return { ...base, name: `${trigger.key}_alert`, language: 'en_US', category: 'MARKETING', body: 'Hi {{1}}, welcome back!', variables: [{ position: 1, source: 'name' }] };
  }
  if (channel === 'email') return { ...base, subject: '', body: '<p>Hi {{name}},</p>\n<p></p>' };
  return { ...base, title: '', body: '', url: '{{site_url}}', platforms: { web: true, ios: false, android: false } };
}

export default function TemplateEditor({ trigger, channel, template, variables, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => template ? structuredClone(template) : blank(channel, trigger));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastFocused = useRef(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const ctx = useMemo(() => ({ ...exampleContext(variables), trigger_name: trigger.name }), [variables, trigger]);
  const positions = channel === 'whatsapp' ? positionsIn(form.body) : [];
  const mapping = positions.map((p) => form.variables?.find((v) => v.position === p) || { position: p, source: '' });
  const preview = renderTemplate({ ...form, variables: mapping }, ctx);

  const setMapping = (position, source) => {
    setForm((f) => ({
      ...f,
      variables: [...(f.variables || []).filter((v) => v.position !== position), { position, source }].sort((a, b) => a.position - b.position),
    }));
  };

  // Insert a placeholder at the cursor of whichever field was last focused.
  const insert = (token) => {
    const el = lastFocused.current;
    if (!el) return;
    const key = el.name;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const value = el.value.slice(0, start) + token + el.value.slice(end);
    setForm((f) => ({ ...f, [key]: value }));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  };

  const nextPosition = (positions.at(-1) || 0) + 1;
  const insertWhatsApp = (source) => {
    insert(`{{${nextPosition}}}`);
    setMapping(nextPosition, source);
  };

  const validate = () => {
    if (channel === 'whatsapp') {
      if (!/^[a-z0-9_]{1,512}$/.test(form.name)) return 'Template name: lowercase letters, digits and underscores only (Meta rule).';
      if (!form.body.trim()) return 'Body is required.';
      if (positions.some((p, i) => p !== i + 1)) return 'Variables must be numbered in order: {{1}}, {{2}}, {{3}}…';
      if (mapping.some((m) => !m.source)) return 'Map every {{n}} variable to a value.';
      if (/^[\s\p{P}]*\{\{\s*\d+\s*\}\}|\{\{\s*\d+\s*\}\}[\s\p{P}]*$/u.test(form.body)) return 'Meta rejects templates that start or end with a variable (even with just punctuation after it). Add words before/after it.';
    }
    if (channel === 'email' && (!form.subject.trim() || !form.body.trim())) return 'Subject and body are required.';
    if (channel === 'webpush' && (!form.title.trim() || !form.body.trim())) return 'Title and body are required.';
    return '';
  };

  const save = async (e) => {
    e.preventDefault();
    const v = validate();
    if (v) { setError(v); return; }
    setBusy(true); setError('');
    try {
      await onSave(channel === 'whatsapp' ? { ...form, variables: mapping } : form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const fieldProps = (name) => ({ name, value: form[name] ?? '', onChange: set(name), onFocus: (e) => { lastFocused.current = e.target; } });

  return (
    <Modal
      wide
      title={`${template ? 'Edit' : 'Create'} ${CHANNEL_TITLE[channel]} template · ${trigger.name}`}
      onClose={onClose}
      footer={(
        <>
          {template && <button type="button" className="btn btn-danger" onClick={onDelete} disabled={busy}>Delete</button>}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="tpl-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : channel === 'whatsapp' && !template ? 'Save & submit to Meta' : 'Save'}
          </button>
        </>
      )}
    >
      <div className="editor">
        <form id="tpl-form" className="stack" onSubmit={save}>
          <div className="row-between">
            <span className="small muted">Trigger: <code>{trigger.key}</code></span>
            <label className="inline small">Enabled <Toggle checked={!!form.enabled} onChange={(v) => setForm((f) => ({ ...f, enabled: v }))} label="Enabled" /></label>
          </div>

          {channel === 'whatsapp' && (
            <>
              <div className="grid-3">
                <label>Template name<input {...fieldProps('name')} placeholder="login_alert" /></label>
                <label>Category
                  <select {...fieldProps('category')}>
                    <option value="MARKETING">Marketing</option>
                    <option value="UTILITY">Utility</option>
                  </select>
                  <span className="hint">Meta rejects Utility unless it is a clear transaction update; Marketing is approved more reliably.</span>
                </label>
                <label>Language
                  <select {...fieldProps('language')}>{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </label>
              </div>
              <label>Body<textarea rows={5} {...fieldProps('body')} placeholder="Hi {{1}}, welcome back!" /></label>
              <div className="chips">
                <span className="small muted">Insert variable:</span>
                {variables.map((v) => <button type="button" key={v.key} className="chip" onClick={() => insertWhatsApp(v.key)}>{v.label}</button>)}
              </div>
              {positions.length > 0 && (
                <div className="mapping">
                  <div className="small muted">Variable mapping (what fills each slot when sending)</div>
                  {mapping.map((m) => (
                    <div key={m.position} className="mapping-row">
                      <code>{`{{${m.position}}}`}</code>
                      <span>→</span>
                      <select value={m.source} onChange={(e) => setMapping(m.position, e.target.value)}>
                        <option value="">Choose…</option>
                        {variables.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              )}
              {template && <p className="hint">Changing name, body or variables re-submits the template to Meta (status goes back to Pending).</p>}
            </>
          )}

          {channel === 'email' && (
            <>
              <label>Subject<input {...fieldProps('subject')} placeholder="You logged in successfully" /></label>
              <label>Body (HTML allowed)<textarea rows={9} className="mono" {...fieldProps('body')} /></label>
              <div className="chips">
                <span className="small muted">Insert variable:</span>
                {variables.map((v) => <button type="button" key={v.key} className="chip" onClick={() => insert(`{{${v.key}}}`)}>{v.label}</button>)}
              </div>
            </>
          )}

          {channel === 'webpush' && (
            <>
              <label>Title<input {...fieldProps('title')} placeholder="Welcome back!" /></label>
              <label>Body<textarea rows={3} {...fieldProps('body')} /></label>
              <label>Open URL on click<input {...fieldProps('url')} /></label>
              <div className="chips">
                <span className="small muted">Insert variable:</span>
                {variables.map((v) => <button type="button" key={v.key} className="chip" onClick={() => insert(`{{${v.key}}}`)}>{v.label}</button>)}
              </div>
              <fieldset className="platforms">
                <legend className="small muted">Platforms</legend>
                <label className="inline"><input type="checkbox" checked readOnly /> Web (browser)</label>
                <label className="inline muted"><input type="checkbox" checked={false} disabled /> iOS app (off)</label>
                <label className="inline muted"><input type="checkbox" checked={false} disabled /> Android app (off)</label>
              </fieldset>
            </>
          )}

          {error && <div className="alert alert-error">{error}</div>}
        </form>

        <aside className="preview">
          <div className="small muted">Preview with sample data</div>
          {channel === 'whatsapp' && <div className="wa-bubble">{preview.body || <span className="muted">Message…</span>}</div>}
          {channel === 'email' && (
            <div className="email-preview">
              <div className="email-subject">{preview.subject || <span className="muted">Subject…</span>}</div>
              <iframe title="Email preview" sandbox="" srcDoc={`<div style="font-family:system-ui;font-size:14px">${preview.body}</div>`} />
            </div>
          )}
          {channel === 'webpush' && (
            <div className="push-preview">
              <div className="push-icon">🔔</div>
              <div>
                <div className="push-title">{preview.title || 'Title'}</div>
                <div className="small">{preview.body || 'Body'}</div>
                <div className="hint">{preview.url}</div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </Modal>
  );
}
