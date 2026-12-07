import { generateVAPIDKeys, sendNotification } from 'web-push';
import type { DbPushSubscription, DbState } from './databaseModel.ts';

export interface QueuedPush {
  userId: number;
  notifId?: number;
  title: string;
  body: string;
  url: string;
  kind?: string;
}

const pushQueues = new WeakMap<DbState, QueuedPush[]>();

export function ensureVapidKeys(db: DbState): {
  publicKey: string;
  privateKey: string;
  subject: string;
  created: boolean;
} {
  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:contact@estm.edu.sn').trim();

  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv, subject, created: false };
  }

  let created = false;
  if (!db.settings.vapid_public_key || !db.settings.vapid_private_key) {
    const pair = generateVAPIDKeys();
    db.settings.vapid_public_key = pair.publicKey;
    db.settings.vapid_private_key = pair.privateKey;
    created = true;
  }

  return {
    publicKey: db.settings.vapid_public_key,
    privateKey: db.settings.vapid_private_key,
    subject,
    created,
  };
}

export function queuePushNotification(db: DbState, item: QueuedPush): void {
  if (!item.userId) return;
  let queue = pushQueues.get(db);
  if (!queue) {
    queue = [];
    pushQueues.set(db, queue);
  }
  queue.push(item);
}

function drainPushQueue(db: DbState): QueuedPush[] {
  const queue = pushQueues.get(db);
  if (!queue || queue.length === 0) return [];
  pushQueues.set(db, []);
  const dedup = new Map<string, QueuedPush>();
  for (const item of queue) {
    const key = item.notifId
      ? `${item.userId}:id:${item.notifId}`
      : `${item.userId}:${item.url}:${item.title}`;
    dedup.set(key, item);
  }
  return Array.from(dedup.values());
}

async function deliverToSubscription(
  sub: DbPushSubscription,
  payloadStr: string,
  vapid: { publicKey: string; privateKey: string; subject: string }
): Promise<'ok' | 'gone' | 'err'> {
  try {
    await sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      payloadStr,
      {
        TTL: 86400,
        urgency: 'high',
        vapidDetails: {
          subject: vapid.subject,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
      }
    );
    return 'ok';
  } catch (err) {
    const statusCode = (err as { statusCode?: number })?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      return 'gone';
    }
    return 'err';
  }
}

export async function flushQueuedPushNotifications(db: DbState): Promise<boolean> {
  const items = drainPushQueue(db);
  if (items.length === 0) return false;
  const subs = Array.isArray(db.push_subscriptions) ? db.push_subscriptions : [];
  if (subs.length === 0) return false;

  const subsByUser = new Map<number, DbPushSubscription[]>();
  for (const s of subs) {
    const list = subsByUser.get(s.user_id) || [];
    list.push(s);
    subsByUser.set(s.user_id, list);
  }

  const tasks: Array<{ endpoint: string; promise: Promise<'ok' | 'gone' | 'err'> }> = [];
  const vapid = ensureVapidKeys(db);

  for (const item of items) {
    const userSubs = subsByUser.get(item.userId);
    if (!userSubs || userSubs.length === 0) continue;
    const payloadStr = JSON.stringify({
      id: item.notifId || 0,
      title: item.title || 'ESTM Entraide',
      body: item.body || '',
      url: item.url || '/?page=notifications',
      kind: item.kind || 'general',
      tag: item.notifId ? `estm-notif-${item.notifId}` : `estm-notif-${item.kind || 'general'}`,
    });
    for (const sub of userSubs) {
      tasks.push({
        endpoint: sub.endpoint,
        promise: deliverToSubscription(sub, payloadStr, vapid),
      });
    }
  }

  if (tasks.length === 0) return false;

  const results = await Promise.race([
    Promise.all(tasks.map((t) => t.promise)),
    new Promise<Array<'ok' | 'gone' | 'err'>>((resolve) =>
      setTimeout(() => resolve(tasks.map(() => 'err')), 3000)
    ),
  ]);

  const deadEndpoints = new Set<string>();
  results.forEach((r, idx) => {
    if (r === 'gone') deadEndpoints.add(tasks[idx].endpoint);
  });

  if (deadEndpoints.size > 0 && Array.isArray(db.push_subscriptions)) {
    const before = db.push_subscriptions.length;
    db.push_subscriptions = db.push_subscriptions.filter((s) => !deadEndpoints.has(s.endpoint));
    return db.push_subscriptions.length !== before;
  }
  return false;
}

export async function sendDirectPushToUser(
  db: DbState,
  userId: number,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<{ sent: number; failed: number; pruned: boolean }> {
  const subs = (db.push_subscriptions || []).filter((s) => s.user_id === userId);
  if (subs.length === 0) return { sent: 0, failed: 0, pruned: false };
  const vapid = ensureVapidKeys(db);
  const payloadStr = JSON.stringify({
    id: Date.now(),
    title: payload.title || 'ESTM Entraide',
    body: payload.body || '',
    url: payload.url || '/?page=notifications',
    kind: 'test',
    tag: payload.tag || 'estm-notif-test',
  });

  const results = await Promise.all(subs.map((s) => deliverToSubscription(s, payloadStr, vapid)));
  const dead = new Set<string>();
  let sent = 0;
  let failed = 0;
  results.forEach((r, idx) => {
    if (r === 'ok') sent++;
    else {
      failed++;
      if (r === 'gone') dead.add(subs[idx].endpoint);
    }
  });
  let pruned = false;
  if (dead.size > 0 && Array.isArray(db.push_subscriptions)) {
    const before = db.push_subscriptions.length;
    db.push_subscriptions = db.push_subscriptions.filter((s) => !dead.has(s.endpoint));
    pruned = db.push_subscriptions.length !== before;
  }
  return { sent, failed, pruned };
}
