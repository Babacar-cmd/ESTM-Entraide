import { apiFetch } from './apiClient';

const DEVICE_NOTIF_PREF_KEY = 'estm_device_notif';
const DEVICE_NOTIF_DISMISSED_KEY = 'estm_device_notif_dismissed';

export type DeviceNotifPermission = NotificationPermission | 'unsupported';

let lastSyncedSignature = '';

export function isDeviceNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isPushNotificationSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getDeviceNotificationPermission(): DeviceNotifPermission {
  if (!isDeviceNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isDeviceNotificationEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(DEVICE_NOTIF_PREF_KEY) !== '0';
}

export function setDeviceNotificationEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DEVICE_NOTIF_PREF_KEY, enabled ? '1' : '0');
}

export function isDeviceNotificationPromptDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(DEVICE_NOTIF_DISMISSED_KEY) === '1';
}

export function dismissDeviceNotificationPrompt(): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(DEVICE_NOTIF_DISMISSED_KEY, '1');
}

export async function requestDeviceNotificationPermission(): Promise<DeviceNotifPermission> {
  if (!isDeviceNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setDeviceNotificationEnabled(true);
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function clearPushSyncCache(): void {
  lastSyncedSignature = '';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function keysEqual(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const bytesA = new Uint8Array(a);
  if (bytesA.length !== b.length) return false;
  for (let i = 0; i < bytesA.length; i += 1) {
    if (bytesA[i] !== b[i]) return false;
  }
  return true;
}

async function waitForActiveServiceWorker(timeoutMs = 5000): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    const reg = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    return reg;
  } catch {
    return null;
  }
}

export async function getCurrentPushEndpoint(): Promise<string | null> {
  if (!isPushNotificationSupported()) return null;
  try {
    const reg = await waitForActiveServiceWorker(2000);
    if (!reg?.pushManager) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint || null;
  } catch {
    return null;
  }
}

export async function syncPushSubscription(
  vapidPublicKey?: string,
  userId?: number,
  force = false
): Promise<boolean> {
  if (!vapidPublicKey || !isPushNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  if (!force && !isDeviceNotificationEnabled()) return false;

  try {
    const reg = await waitForActiveServiceWorker();
    if (!reg?.pushManager) return false;

    const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
    let sub = await reg.pushManager.getSubscription();

    if (sub && sub.options?.applicationServerKey && !keysEqual(sub.options.applicationServerKey, appServerKey)) {
      try {
        await sub.unsubscribe();
      } catch {
        // Ignore stale subscription cleanup errors
      }
      sub = null;
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      });
    }

    const json = sub.toJSON();
    const endpoint = json.endpoint || sub.endpoint;
    const p256dh = json.keys?.p256dh || '';
    const auth = json.keys?.auth || '';
    if (!endpoint || !p256dh || !auth) return false;

    const signature = `${userId || 0}:${vapidPublicKey}:${endpoint}`;
    if (!force && lastSyncedSignature === signature) {
      return true;
    }

    await apiFetch('/api/push/subscribe', {
      method: 'POST',
      body: {
        endpoint,
        keys: { p256dh, auth },
      },
    });
    lastSyncedSignature = signature;
    return true;
  } catch {
    return false;
  }
}

export async function unsubscribePushSubscription(): Promise<void> {
  clearPushSyncCache();
  let endpoint: string | null = null;
  if (isPushNotificationSupported()) {
    try {
      const reg = await waitForActiveServiceWorker(2500);
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe();
      }
    } catch {
      // Ignore browser unsubscribe error
    }
  }
  try {
    await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      body: endpoint ? { endpoint } : { all: true },
    });
  } catch {
    // Ignore network error during cleanup
  }
}

export async function testServerPush(): Promise<{ sent: number; failed: number }> {
  try {
    const res = await apiFetch<{ ok?: boolean; sent?: number; failed?: number }>('/api/push/test', {
      method: 'POST',
      body: {},
    });
    return {
      sent: Number(res.sent || 0),
      failed: Number(res.failed || 0),
    };
  } catch {
    return { sent: 0, failed: 0 };
  }
}

export async function showDeviceNotification(params: {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
  force?: boolean;
  onNavigateUrl?: (url: string) => void;
}): Promise<boolean> {
  if (!isDeviceNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  if (!params.force && !isDeviceNotificationEnabled()) return false;

  const title = (params.title || 'ESTM Entraide').trim();
  const body = (params.body || '').trim();
  const tag = params.tag || 'estm-notif';
  const url = params.url || '/?page=notifications';

  const swOptions: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: body || undefined,
    icon: '/assets/aistudio/icon-192_f588872b.png',
    badge: '/assets/aistudio/favicon-32_cbc4e756.png',
    tag,
    renotify: true,
    silent: false,
    vibrate: [180, 70, 220],
    data: { url },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, swOptions);
        return true;
      }
    } catch {
      // Fallback to window Notification constructor
    }
  }

  try {
    const n = new Notification(title, {
      body: body || undefined,
      icon: '/assets/aistudio/icon-192_f588872b.png',
      tag,
      silent: false,
    });
    n.onclick = () => {
      try {
        window.focus();
        if (url && params.onNavigateUrl) {
          params.onNavigateUrl(url);
        }
      } finally {
        n.close();
      }
    };
    return true;
  } catch {
    return false;
  }
}
