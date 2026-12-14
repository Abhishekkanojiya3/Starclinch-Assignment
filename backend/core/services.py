"""Turns a fired trigger into deliveries on each enabled channel, and logs every attempt."""
import logging
import os
import re
import threading

from django.conf import settings
from django.db import close_old_connections
from django.utils import timezone

from .channels import ProviderError, mail, webpush, whatsapp
from .models import DeliveryLog, Template, Trigger

log = logging.getLogger('core')

VARIABLES = [
    {'key': 'name', 'label': 'User name', 'example': 'Asha'},
    {'key': 'email', 'label': 'User email', 'example': 'asha@example.com'},
    {'key': 'phone', 'label': 'User phone', 'example': '+919876543210'},
    {'key': 'trigger_name', 'label': 'Trigger name', 'example': 'Login'},
    {'key': 'time', 'label': 'Event time', 'example': '14 Dec 2026, 10:30'},
    {'key': 'site_url', 'label': 'Website URL', 'example': 'https://notifyhub.vercel.app'},
]
EXAMPLES = {v['key']: v['example'] for v in VARIABLES}


def build_context(user, trigger, extra=None):
    now = timezone.localtime()
    ctx = {
        'name': user.name or user.email.split('@')[0],
        'email': user.email,
        'phone': user.phone,
        'trigger_name': trigger.name,
        'time': now.strftime('%d %b %Y, %I:%M %p'),
        'site_url': settings.FRONTEND_URL,
    }
    if extra:  # website may pass extra values, but never override identity fields
        ctx.update({k: str(v) for k, v in extra.items() if k not in ('name', 'email', 'phone')})
    return ctx


def render_named(text, ctx):
    return re.sub(r'\{\{\s*([a-zA-Z_][\w.]*)\s*\}\}', lambda m: str(ctx.get(m.group(1), m.group(0))), text or '')


def render_positional(text, mapping, ctx):
    by_pos = {str(v.get('position')): v.get('source') for v in mapping or []}
    return re.sub(r'\{\{\s*(\d+)\s*\}\}', lambda m: str(ctx.get(by_pos.get(m.group(1)), m.group(0))), text or '')


def deliver(tpl, user, *, ctx=None, is_test=False, to=None):
    """Send one template to one user. Never raises; returns the DeliveryLog."""
    trigger = tpl.trigger
    ctx = ctx or build_context(user, trigger)
    entry = DeliveryLog(trigger_key=trigger.key, channel=tpl.channel, user=user, is_test=is_test)
    try:
        if tpl.channel == 'whatsapp':
            entry.recipient = to or user.phone
            if not entry.recipient:
                entry.status, entry.detail = 'skipped', 'User has no WhatsApp number'
            elif tpl.status == 'APPROVED':
                entry.provider_id = whatsapp.send_template(tpl, entry.recipient, ctx)
                entry.detail = f'WhatsApp template "{tpl.name}" sent'
            elif os.getenv('WHATSAPP_TEXT_FALLBACK', 'true').lower() == 'true':
                # Meta only lets businesses start chats with APPROVED templates, but plain text is allowed
                # for 24h after the user last messaged the business number (customer-service window).
                entry.provider_id = whatsapp.send_text(entry.recipient, render_positional(tpl.body, tpl.variables, ctx))
                entry.detail = (f'Template is {tpl.status or "not submitted"} at Meta, so sent as plain text. '
                                'Arrives only if this number messaged the WhatsApp test number in the last 24h.')
            else:
                raise ProviderError(f'Template is {tpl.status or "not submitted"}; Meta only sends APPROVED templates. Click Sync.')
        elif tpl.channel == 'email':
            entry.recipient = to or user.email
            subject = render_named(tpl.subject, ctx)
            entry.provider_id = mail.send_email(entry.recipient, subject, render_named(tpl.body, ctx))
            entry.detail = f'Subject: {subject}'
        else:
            title = render_named(tpl.title, ctx)
            if to:
                entry.recipient = to
                entry.provider_id = webpush.send_push(title, render_named(tpl.body, ctx), render_named(tpl.url, ctx), subscription_id=to)
            else:
                entry.recipient = webpush.external_id_for(user.pk)
                args = (title, render_named(tpl.body, ctx), render_named(tpl.url, ctx))
                try:
                    entry.provider_id = webpush.send_push(*args, external_id=user.pk)
                except ProviderError:
                    # Browser subscribed but not yet linked to our user id: fall back to the saved subscription.
                    sid = user.push_subscription_id or ''
                    if not sid or sid == 'browser-local' or sid.startswith('local-'):
                        raise
                    entry.recipient = user.push_subscription_id
                    entry.provider_id = webpush.send_push(*args, subscription_id=user.push_subscription_id)
            entry.detail = f'Push: {title}'
        if not entry.status:
            entry.status = 'sent'
    except ProviderError as e:
        entry.status, entry.detail = 'failed', str(e)
    except Exception as e:  # noqa: BLE001 - never let one channel break the others
        log.exception('Delivery crashed')
        entry.status, entry.detail = 'failed', f'Unexpected error: {e}'
    entry.save()
    log.info('notify %s/%s -> %s: %s %s', trigger.key, tpl.channel, entry.recipient, entry.status, entry.detail)
    return entry


def fire(trigger_key, user, extra=None):
    """Fire a trigger for a user synchronously. Returns list of DeliveryLog."""
    trigger = Trigger.objects.filter(key=trigger_key).first()
    if not trigger:
        raise Trigger.DoesNotExist(trigger_key)
    if not trigger.is_active:
        return []
    ctx = build_context(user, trigger, extra)
    templates = Template.objects.filter(trigger=trigger, enabled=True).select_related('trigger')
    return [deliver(t, user, ctx=ctx) for t in templates]


def fire_in_background(trigger_key, user, extra=None):
    """Used by login/logout so the HTTP response isn't held up by provider calls."""
    def run():
        try:
            fire(trigger_key, user, extra)
        except Trigger.DoesNotExist:
            log.warning('Trigger %s not configured', trigger_key)
        except Exception:  # noqa: BLE001
            log.exception('Background fire failed')
        finally:
            close_old_connections()
    threading.Thread(target=run, daemon=True).start()


def run_inactivity_check():
    """Send inactive_1w to users unseen 7+ days, else inactive_1d to users unseen 1+ day. Once per absence."""
    from .models import User
    now = timezone.now()
    sent = checked = 0
    for user in User.objects.filter(is_active=True, last_seen__lte=now - timezone.timedelta(days=1)):
        checked += 1
        days = (now - user.last_seen).days
        level, key = (7, 'inactive_1w') if days >= 7 else (1, 'inactive_1d')
        if user.inactivity_notified_days >= level:
            continue
        try:
            sent += sum(1 for d in fire(key, user) if d.status == 'sent')
        except Trigger.DoesNotExist:
            continue
        user.inactivity_notified_days = level
        user.save(update_fields=['inactivity_notified_days'])
    return {'detail': f'{checked} inactive users checked, {sent} notifications sent.'}
