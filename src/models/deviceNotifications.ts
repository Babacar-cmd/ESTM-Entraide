const DEVICE_NOTIF_PREF_KEY = 'estm_device_notif';
const DEVICE_NOTIF_DISMISSED_KEY = 'estm_device_notif_dismissed';

export type DeviceNotifPermission = NotificationPermission | 'unsupported';

export function isDeviceNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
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

  const swOptions: NotificationOptions & { renotify?: boolean } = {
    body: body || undefined,
    icon: '/assets/aistudio/icon-192_f588872b.png',
    badge: '/assets/aistudio/favicon-32_cbc4e756.png',
    tag,
    renotify: true,
    silent: false,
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
