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
  await OneSignal.User.PushSubscription.optIn();
  // The id can arrive a moment after opt-in.
  for (let i = 0; i < 20 && !OneSignal.User.PushSubscription.id; i++) {
    await new Promise((r) => setTimeout(r, 250));
  }
  const id = OneSignal.User.PushSubscription.id;
  if (!id) throw new Error('Subscribed, but OneSignal did not return a subscription id yet. Try again.');
  return id;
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
