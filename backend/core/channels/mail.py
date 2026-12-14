"""Transactional email. EMAIL_PROVIDER = brevo | smtp | postmark | resend."""
import os
import smtplib
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

import requests

from . import ProviderError, env_required

TIMEOUT = 15


def _post(url, headers, payload, provider):
    try:
        r = requests.post(url, headers=headers, json=payload, timeout=TIMEOUT)
    except requests.RequestException as e:
        raise ProviderError(f'{provider} unreachable: {e}') from e
    data = r.json() if r.content else {}
    if r.status_code >= 400 or (provider == 'Postmark' and data.get('ErrorCode')):
        msg = data.get('message') or data.get('Message') or r.text
        raise ProviderError(f'{provider}: {msg}')
    return data


def send_email(to, subject, html):
    if not to:
        raise ProviderError('No email address')
    provider = os.getenv('EMAIL_PROVIDER', 'brevo').lower()
    sender = env_required('EMAIL_FROM')
    sender_name = os.getenv('EMAIL_FROM_NAME', 'NotifyHub')

    if provider == 'brevo':
        d = _post('https://api.brevo.com/v3/smtp/email',
                  {'api-key': env_required('BREVO_API_KEY'), 'accept': 'application/json'},
                  {'sender': {'email': sender, 'name': sender_name}, 'to': [{'email': to}],
                   'subject': subject, 'htmlContent': html}, 'Brevo')
        return d.get('messageId', '')
    if provider == 'postmark':
        d = _post('https://api.postmarkapp.com/email',
                  {'X-Postmark-Server-Token': env_required('POSTMARKAPP_TOKEN'), 'Accept': 'application/json'},
                  {'From': f'{sender_name} <{sender}>', 'To': to, 'Subject': subject,
                   'HtmlBody': html, 'MessageStream': 'outbound'}, 'Postmark')
        return d.get('MessageID', '')
    if provider == 'resend':
        d = _post('https://api.resend.com/emails',
                  {'Authorization': f"Bearer {env_required('RESEND_API_KEY')}"},
                  {'from': f'{sender_name} <{sender}>', 'to': [to], 'subject': subject, 'html': html}, 'Resend')
        return d.get('id', '')
    if provider == 'smtp':
        return _send_smtp(sender, sender_name, to, subject, html)
    raise ProviderError(f'Unknown EMAIL_PROVIDER "{provider}"')


def _smtp_connect():
    """Brevo SMTP relay by default. Port 2525 because some hosts (e.g. Render free) block 25/465/587."""
    host = os.getenv('SMTP_HOST', 'smtp-relay.brevo.com')
    port = int(os.getenv('SMTP_PORT', '2525'))
    try:
        server = smtplib.SMTP(host, port, timeout=TIMEOUT)
        server.starttls()
        server.login(env_required('SMTP_USER'), env_required('SMTP_PASSWORD'))
        return server
    except smtplib.SMTPAuthenticationError as e:
        raise ProviderError(f'SMTP login rejected ({e.smtp_code}). Check SMTP_USER (the "Login" on Brevo\'s SMTP page) and SMTP_PASSWORD (the SMTP key).') from e
    except (OSError, smtplib.SMTPException) as e:
        raise ProviderError(f'SMTP {host}:{port} failed: {e}') from e


def _send_smtp(sender, sender_name, to, subject, html):
    msg = EmailMessage()
    msg['From'] = formataddr((sender_name, sender))
    msg['To'] = to
    msg['Subject'] = subject
    msg['Message-ID'] = make_msgid(domain=sender.split('@')[-1])
    msg.set_content('This email needs an HTML-capable mail client.')
    msg.add_alternative(html, subtype='html')
    server = _smtp_connect()
    try:
        server.send_message(msg)
    except smtplib.SMTPException as e:
        raise ProviderError(f'SMTP send failed: {e}') from e
    finally:
        try:
            server.quit()
        except smtplib.SMTPException:
            pass
    return msg['Message-ID']
