"""WhatsApp Cloud API: template management on the WABA + template message sends."""
import os
import re

import requests

from . import ProviderError, env_required

TIMEOUT = 15


def _base():
    return f"https://graph.facebook.com/{os.getenv('WHATSAPP_API_VERSION', 'v21.0')}"


def _headers():
    return {'Authorization': f"Bearer {env_required('WHATSAPP_ACCESS_TOKEN')}"}


def _call(method, path, **kw):
    try:
        r = requests.request(method, f'{_base()}/{path}', headers=_headers(), timeout=TIMEOUT, **kw)
    except requests.RequestException as e:
        raise ProviderError(f'WhatsApp API unreachable: {e}') from e
    data = r.json() if r.content else {}
    if r.status_code >= 400:
        err = data.get('error', {})
        msg = err.get('error_user_msg') or err.get('message') or r.text
        if err.get('code') == 190:
            msg = 'WhatsApp access token expired or invalid. Generate a new one in Meta > API Setup and update WHATSAPP_ACCESS_TOKEN.'
        raise ProviderError(f'WhatsApp: {msg}')
    return data


def _body_component(tpl, examples):
    comp = {'type': 'BODY', 'text': tpl.body}
    positions = sorted({int(p) for p in re.findall(r'\{\{\s*(\d+)\s*\}\}', tpl.body)})
    if positions:
        mapping = {int(v['position']): v['source'] for v in tpl.variables or []}
        comp['example'] = {'body_text': [[str(examples.get(mapping.get(p), f'value{p}')) for p in positions]]}
    return comp


def create_template(tpl, examples):
    """Submit to Meta for review. Returns (meta_id, status)."""
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    data = _call('POST', f'{waba}/message_templates', json={
        'name': tpl.name,
        'language': tpl.language or 'en_US',
        'category': tpl.category or 'UTILITY',
        'components': [_body_component(tpl, examples)],
    })
    return data.get('id', ''), data.get('status', 'PENDING')


def edit_template(tpl, examples):
    """Edit body of an existing Meta template (name/language can't change on Meta)."""
    # Category is not sent: Meta refuses category changes on approved templates (and may have re-categorised it).
    _call('POST', tpl.meta_template_id, json={'components': [_body_component(tpl, examples)]})


def delete_template(tpl):
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    params = {'name': tpl.name}
    if tpl.meta_template_id:
        params['hsm_id'] = tpl.meta_template_id
    _call('DELETE', f'{waba}/message_templates', params=params)


def fetch_status(tpl):
    """Returns (status, rejected_reason, meta_id). Also copies Meta's (possibly re-assigned) category onto tpl."""
    if tpl.meta_template_id:
        d = _call('GET', tpl.meta_template_id, params={'fields': 'status,rejected_reason,name,category'})
        tpl.category = d.get('category') or tpl.category
        return d.get('status', ''), _reason(d), tpl.meta_template_id
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    d = _call('GET', f'{waba}/message_templates', params={'name': tpl.name, 'fields': 'id,status,rejected_reason,language,category'})
    for t in d.get('data', []):
        if t.get('language') == tpl.language:
            tpl.category = t.get('category') or tpl.category
            return t.get('status', ''), _reason(t), t.get('id', '')
    raise ProviderError(f'Template "{tpl.name}" not found on Meta. Save it again to resubmit.')


REASONS = {
    'INCORRECT_CATEGORY': 'Meta thinks the category is wrong (moved to Marketing). Use wording about a specific account event.',
    'INVALID_FORMAT': 'Invalid format: check variables and wording.',
    'PROMOTIONAL': 'Promotional content is not allowed in this category.',
    'ABUSIVE_CONTENT': 'Content flagged by Meta.',
}


def _reason(d):
    r = d.get('rejected_reason') or ''
    return '' if r in ('NONE', 'null') else REASONS.get(r, r)


def send_template(tpl, to_phone, ctx):
    to = re.sub(r'\D', '', to_phone or '')
    if not to:
        raise ProviderError('No WhatsApp number')
    mapping = sorted(tpl.variables or [], key=lambda v: int(v['position']))
    template = {'name': tpl.name, 'language': {'code': tpl.language or 'en_US'}}
    if mapping:
        template['components'] = [{
            'type': 'body',
            'parameters': [{'type': 'text', 'text': str(ctx.get(v['source'], '')) or '-'} for v in mapping],
        }]
    data = _call('POST', f"{env_required('PHONE_NUMBER_ID')}/messages", json={
        'messaging_product': 'whatsapp', 'to': to, 'type': 'template', 'template': template,
    })
    msgs = data.get('messages') or [{}]
    return msgs[0].get('id', '')


def send_text(to_phone, body):
    """Free-form text. Meta accepts it only inside the 24h customer-service window
    (the user messaged the business number recently); outside it, Meta still returns 200
    here and reports failure later (error 131047) via webhook."""
    to = re.sub(r'\D', '', to_phone or '')
    if not to:
        raise ProviderError('No WhatsApp number')
    data = _call('POST', f"{env_required('PHONE_NUMBER_ID')}/messages", json={
        'messaging_product': 'whatsapp', 'to': to, 'type': 'text', 'text': {'body': body, 'preview_url': False},
    })
    msgs = data.get('messages') or [{}]
    return msgs[0].get('id', '')


def find_by_name(tpl):
    """The Meta template with this name + language, or None."""
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    d = _call('GET', f'{waba}/message_templates', params={'name': tpl.name, 'fields': 'id,name,status,category,language,components'})
    return next((t for t in d.get('data', []) if t.get('name') == tpl.name and t.get('language') == tpl.language), None)


def body_of(meta_template):
    return next((c.get('text', '') for c in meta_template.get('components', []) if c.get('type') == 'BODY'), '')
