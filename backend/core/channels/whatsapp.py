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
    payload = {'components': [_body_component(tpl, examples)]}
    if tpl.category:
        payload['category'] = tpl.category
    _call('POST', tpl.meta_template_id, json=payload)


def delete_template(tpl):
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    params = {'name': tpl.name}
    if tpl.meta_template_id:
        params['hsm_id'] = tpl.meta_template_id
    _call('DELETE', f'{waba}/message_templates', params=params)


def fetch_status(tpl):
    """Returns (status, rejected_reason, meta_id)."""
    if tpl.meta_template_id:
        d = _call('GET', tpl.meta_template_id, params={'fields': 'status,rejected_reason,name'})
        return d.get('status', ''), _reason(d), tpl.meta_template_id
    waba = env_required('WHATSAPP_BUSINESS_ACCOUNT_ID')
    d = _call('GET', f'{waba}/message_templates', params={'name': tpl.name, 'fields': 'id,status,rejected_reason,language'})
    for t in d.get('data', []):
        if t.get('language') == tpl.language:
            return t.get('status', ''), _reason(t), t.get('id', '')
    raise ProviderError(f'Template "{tpl.name}" not found on Meta. Save it again to resubmit.')


def _reason(d):
    r = d.get('rejected_reason') or ''
    return '' if r in ('NONE', 'null') else r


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
