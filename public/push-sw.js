self.addEventListener('push', (event) => {
  let payload = {
    title: 'ESTM Entraide',
    body: 'Tu as reçu une nouvelle notification.',
    url: '/?page=notifications',
    tag: 'estm-notif',
    id: 0,
    ts: Math.floor(Date.now() / 1000),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: String(parsed.title || 'ESTM Entraide'),
          body: String(parsed.body || ''),
          url: String(parsed.url || '/?page=notifications'),
          tag: String(parsed.tag || (parsed.id ? `estm-notif-${parsed.id}` : 'estm-notif')),
          id: Number(parsed.id || 0),
          ts: Number(parsed.ts || Math.floor(Date.now() / 1000)),
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // Ignore malformed push body
      }
    }
  }

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      let hasFocusedVisibleClient = false;
      for (const client of windowClients) {
        if (client.visibilityState === 'visible' && client.focused) {
          hasFocusedVisibleClient = true;
        }
        try {
          client.postMessage({
            type: 'estm-push',
            ...payload,
          });
        } catch {
          // Ignore postMessage errors
        }
      }

      if (!hasFocusedVisibleClient) {
        await self.registration.showNotification(payload.title, {
          body: payload.body || undefined,
          icon: '/assets/aistudio/icon-192_f588872b.png',
          badge: '/assets/aistudio/favicon-32_cbc4e756.png',
          tag: payload.tag,
          renotify: true,
          silent: false,
          vibrate: [180, 70, 220],
          data: { url: payload.url || '/?page=notifications' },
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '/?page=notifications';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        try {
          const clientOrigin = new URL(client.url).origin;
          if (clientOrigin === self.location.origin) {
            if ('focus' in client) {
              await client.focus();
            }
            client.postMessage({
              type: 'estm-open-url',
              url: rawUrl,
            });
            return;
          }
        } catch {
          // Ignore invalid client URL
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const appServerKey = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
      if (!appServerKey || !self.registration.pushManager) return;
      try {
        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
        const json = newSub.toJSON();
        if (json && json.endpoint && json.keys && json.keys.p256dh && json.keys.auth) {
          await fetch('/api/push/subscribe', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              endpoint: json.endpoint,
              keys: json.keys,
            }),
          });
        }
      } catch {
        // Resync happens on next app launch
      }
    })()
  );
});
