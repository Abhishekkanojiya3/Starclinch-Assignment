"""Web Push through OneSignal (web only: no iOS/Android)."""
import requests

from . import ProviderError, env_required

TIMEOUT = 15


def external_id_for(user_pk):
    """OneSignal blocks trivial external ids like "1"; must match pushExternalId() in frontend/src/push.js."""
    return f'notifyhub-user-{user_pk}'


def send_push(title, body, url, *, external_id=None, subscription_id=None):
    if not external_id and not subscription_id:
        raise ProviderError('User has no browser subscription. Enable notifications on the Home page.')
    key = env_required('ONESIGNAL_REST_API_KEY')
    scheme = 'Key' if key.startswith('os_v2_') else 'Basic'
    payload = {
        'app_id': env_required('ONESIGNAL_APP_ID'),
        'target_channel': 'push',
        'headings': {'en': title},
        'contents': {'en': body},
        'isAnyWeb': True, 'isIos': False, 'isAndroid': False,
    }
    if url:
        payload['web_url'] = url
    if subscription_id:
        payload['include_subscription_ids'] = [subscription_id]
    else:
        payload['include_aliases'] = {'external_id': [external_id_for(external_id)]}
    try:
        r = requests.post('https://api.onesignal.com/notifications', json=payload, timeout=TIMEOUT,
                          headers={'Authorization': f'{scheme} {key}', 'Content-Type': 'application/json'})
    except requests.RequestException as e:
        raise ProviderError(f'OneSignal unreachable: {e}') from e
    data = r.json() if r.content else {}
    errors = data.get('errors')
    if r.status_code >= 400 or not data.get('id'):
        if isinstance(errors, dict) and errors.get('invalid_aliases') or 'not subscribed' in str(errors):
            raise ProviderError('OneSignal: this user has no subscribed browser. Enable notifications on the Home page.')
        raise ProviderError(f'OneSignal: {errors or r.text}')
    return data['id']
