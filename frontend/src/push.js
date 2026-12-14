// Web Push via OneSignal Web SDK v16 (browser only, no iOS/Android apps).
// With no VITE_ONESIGNAL_APP_ID set (e.g. mock mode) we fall back to the plain
// browser Notification permission so pop-ups still work locally.
const APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID;
export const ONESIGNAL_ENABLED = Boolean(APP_ID);

let ready;
function oneSignal() {
  if (!ONESIGNAL_ENABLED) return Promise.resolve(null);
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: APP_ID,
          allowLocalhostAsSecureOrigin: true,
          serviceWorkerPath: 'OneSignalSDKWorker.js',
        });
        resolve(OneSignal);
      } catch (e) { reject(e); }
    });
    const s = document.createElement('script');
    s.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    s.defer = true;
    s.onerror = () => reject(new Error('Could not load OneSignal SDK (ad-blocker?)'));
    document.head.appendChild(s);
  });
  return ready;
}

export function pushPermission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Ask permission, opt in, and return the subscription id (or 'browser' in fallback mode). */
export async function subscribePush() {
  const OneSignal = await oneSignal();
  if (!OneSignal) {
    const p = await Notification.requestPermission();
    if (p !== 'granted') throw new Error('Notification permission was not granted');
    return 'browser-local';
  }
  await OneSignal.Notifications.requestPermission();
  if (OneSignal.Notifications.permissionNative === 'denied') throw new Error('Notifications are blocked for this site in browser settings.');
  await OneSignal.User.PushSubscription.optIn();
  // OneSignal creates the subscription on its server after opt-in; the id can take several seconds.
  const id = await waitForSubscriptionId(OneSignal, 20000);
  return id; // may be null: onSubscriptionId() saves it when it arrives
}

function waitForSubscriptionId(OneSignal, timeoutMs) {
  const sub = OneSignal.User.PushSubscription;
  if (sub.id && sub.optedIn) return Promise.resolve(sub.id);
  return new Promise((resolve) => {
    const done = (id) => { clearTimeout(timer); clearInterval(poll); sub.removeEventListener('change', onChange); resolve(id || null); };
    const onChange = (e) => { if (e?.current?.id && e.current.optedIn !== false) done(e.current.id); };
    sub.addEventListener('change', onChange);
    const poll = setInterval(() => { if (sub.id && sub.optedIn) done(sub.id); }, 500);
    const timer = setTimeout(() => done(sub.id), timeoutMs);
  });
}

/** Calls cb(id) whenever this browser gets (or already has) an opted-in subscription id. Returns unsubscribe fn. */
export function onSubscriptionId(cb) {
  let off = () => {};
  let cancelled = false;
  oneSignal().then((OneSignal) => {
    if (!OneSignal || cancelled) return;
    const sub = OneSignal.User.PushSubscription;
    if (sub.id && sub.optedIn) cb(sub.id);
    const onChange = (e) => { if (e?.current?.id && e.current.optedIn) cb(e.current.id); };
    sub.addEventListener('change', onChange);
    off = () => sub.removeEventListener('change', onChange);
  }).catch(() => {});
  return () => { cancelled = true; off(); };
}

/** Snapshot of OneSignal's state in this browser, for the status line on Home. */
export async function pushDebugInfo() {
  try {
    const OneSignal = await oneSignal();
    if (!OneSignal) return null;
    return {
      permission: OneSignal.Notifications.permissionNative,
      optedIn: OneSignal.User.PushSubscription.optedIn,
      subscriptionId: OneSignal.User.PushSubscription.id || null,
      onesignalId: OneSignal.User.onesignalId || null,
      externalId: OneSignal.User.externalId || null,
    };
  } catch (e) {
    return { error: e.message };
  }
}

/** Tie this browser to our user id (OneSignal external_id) so the backend can target the user. */
export async function linkPushUser(user) {
  try {
    const OneSignal = await oneSignal();
    if (OneSignal && user?.id) await OneSignal.login(String(user.id));
  } catch { /* push is optional */ }
}

export async function unlinkPushUser() {
  try {
    const OneSignal = await oneSignal();
    if (OneSignal) await OneSignal.logout();
  } catch { /* ignore */ }
}

// Start loading the SDK early so the service worker registers on first visit.
if (ONESIGNAL_ENABLED) oneSignal().catch(() => {});
