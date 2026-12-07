import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  getDb,
  hashPassword,
  nextId,
  passwordVersion,
  sanitizeUser,
  saveDb,
  sessionSecret,
  signSessionToken,
  validatePassword,
  verifyPassword,
} from '../models/databaseModel.ts';
import {
  isStaffOk,
  notifyEveryone,
  nowSec,
  promoName,
  purgeExpiredShop,
  runNotificationSweeps,
  secLog,
  validateAndBuildStoredFile,
  waNumber,
} from '../models/domainModel.ts';
import { sendDirectPushToUser } from '../models/webPushModel.ts';
import {
  clientIp,
  formatClassesForPromo,
  requireAuth,
  resolveSessionUser,
  setAppCookie,
} from '../middleware/authMiddleware.ts';

export async function listBoutique(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  purgeExpiredShop(db);
  const now = nowSec();
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const items = db.shop_items
    .filter((i) => i.expires_at > now)
    .sort((a, b) => b.created_at - a.created_at)
    .map((i) => {
      const au = userMap.get(i.user_id);
      return {
        ...i,
        user_name: au?.name || 'Étudiant',
        owner_level: au ? promoName(db, au.level) : '',
        likes_count: db.shop_likes.filter((l) => l.item_id === i.id).length,
        liked: db.shop_likes.some((l) => l.item_id === i.id && l.user_id === user.id),
        files: db.files.filter((f) => f.owner_type === 'shop' && Number(f.owner_id) === i.id).map(({ data_base64: _, ...r }) => r),
      };
    });
  res.json({ items });
}

export async function createBoutiqueItem(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (isStaffOk(user)) {
    res.status(403).json({ error: 'Réservé aux étudiants entrepreneurs.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 1500);
  const price = String(req.body?.price || '').trim().slice(0, 40);
  const wa = waNumber(String(req.body?.whatsapp || ''));
  const uploads = Array.isArray(req.body?.files) ? req.body.files.slice(0, 4) : [];

  if (title.length < 2 || !wa || uploads.length === 0) {
    res.status(400).json({ error: 'Titre, numéro WhatsApp valide (+221...) et au moins une photo/vidéo requis.' });
    return;
  }
  const iid = nextId(db, 'shop_items');
  const builtFiles = [];
  for (const u of uploads) {
    const r = validateAndBuildStoredFile(u, 'shop', iid, user.id, ['image', 'video']);
    if (r.error) {
      res.status(400).json({ error: r.error });
      return;
    }
    if (r.file) builtFiles.push(r.file);
  }
  const now = nowSec();
  db.shop_items.push({ id: iid, user_id: user.id, title, body, price, whatsapp: wa, created_at: now, expires_at: now + 86400 });
  db.files.push(...builtFiles);
  notifyEveryone(db, user.id, 'shop', `Étudiants Entrepreneurs : ${title}`, `${user.name}${price ? ` · ${price}` : ''} (visible 24h)`, `/?page=boutique#item-${iid}`);
  await saveDb(db);
  res.json({ ok: true, id: iid });
}

export async function toggleBoutiqueLike(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const iid = Number(req.params.id);
  const exists = db.shop_likes.some((l) => l.item_id === iid && l.user_id === user.id);
  if (exists) db.shop_likes = db.shop_likes.filter((l) => !(l.item_id === iid && l.user_id === user.id));
  else db.shop_likes.push({ item_id: iid, user_id: user.id });
  await saveDb(db);
  res.json({ ok: true, liked: !exists });
}

export async function deleteBoutiqueItem(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const iid = Number(req.params.id);
  const item = db.shop_items.find((i) => i.id === iid);
  if (!item || (item.user_id !== user.id && user.role !== 'admin')) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.shop_items = db.shop_items.filter((i) => i.id !== iid);
  db.shop_likes = db.shop_likes.filter((l) => l.item_id !== iid);
  db.files = db.files.filter((f) => !(f.owner_type === 'shop' && Number(f.owner_id) === iid));
  await saveDb(db);
  res.json({ ok: true });
}

export async function listMembers(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, space } = ctx;
  const members = db.users
    .filter(
      (u) =>
        u.level === space &&
        u.status === 'active' &&
        u.pending_approval !== 1 &&
        (u.role === 'student' || u.role === 'manager' || u.role === 'admin')
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => {
      const subs = db.user_subjects.filter((us) => us.user_id === u.id);
      return {
        id: u.id,
        name: u.name,
        role: u.role,
        bio: u.bio,
        klass: u.klass,
        level: u.level,
        filiere: u.filiere,
        staff_role: u.staff_role,
        teams_email: u.email.toLowerCase().endsWith('@estm.edu.sn') ? u.email.toLowerCase() : '',
        help_ids: subs.filter((s) => s.kind === 'help').map((s) => s.subject_id),
        need_ids: subs.filter((s) => s.kind === 'need').map((s) => s.subject_id),
      };
    });
  res.json({ members });
}

export async function listNotifications(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (runNotificationSweeps(db)) {
    await saveDb(db);
  }
  const items = db.notifications
    .filter((n) => n.user_id === user.id)
    .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
    .slice(0, 80);
  res.json({ items });
}

export async function markNotificationsRead(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const nid = req.body?.id ? Number(req.body.id) : null;
  const now = nowSec();
  for (const n of db.notifications) {
    if (n.user_id === user.id && n.read_at === 0 && (!nid || n.id === nid)) {
      n.read_at = now;
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteNotification(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (req.params.id === 'all') {
    db.notifications = db.notifications.filter((n) => n.user_id !== user.id);
  } else {
    const nid = Number(req.params.id);
    db.notifications = db.notifications.filter((n) => !(n.id === nid && n.user_id === user.id));
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const bio = String(req.body?.bio || '').trim().slice(0, 300);
  const klass = String(req.body?.klass || '').trim().slice(0, 10);
  if (name.length < 2) {
    res.status(400).json({ error: 'Nom requis.' });
    return;
  }
  user.name = name;
  user.bio = bio;
  if (klass && formatClassesForPromo(db, user.level).includes(klass)) {
    user.klass = klass;
  }
  await saveDb(db);
  res.json({ ok: true, user: sanitizeUser(user) });
}

export async function updateProfileSubjects(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const helpIds: number[] = Array.isArray(req.body?.help_ids) ? req.body.help_ids.map(Number).filter(Boolean) : [];
  const needIds: number[] = Array.isArray(req.body?.need_ids) ? req.body.need_ids.map(Number).filter(Boolean) : [];
  db.user_subjects = db.user_subjects.filter((s) => s.user_id !== user.id);
  for (const sid of helpIds) db.user_subjects.push({ user_id: user.id, subject_id: sid, kind: 'help' });
  for (const sid of needIds) db.user_subjects.push({ user_id: user.id, subject_id: sid, kind: 'need' });
  await saveDb(db);
  res.json({ ok: true });
}

export async function getProfileSubjects(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const subs = db.user_subjects.filter((s) => s.user_id === user.id);
  res.json({
    help_ids: subs.filter((s) => s.kind === 'help').map((s) => s.subject_id),
    need_ids: subs.filter((s) => s.kind === 'need').map((s) => s.subject_id),
  });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const current = String(req.body?.current || '');
  const nextPw = String(req.body?.password || '');
  if (!verifyPassword(current, user.password_hash)) {
    res.status(403).json({ error: 'Mot de passe actuel incorrect.' });
    return;
  }
  const err = validatePassword(nextPw);
  if (err) {
    res.status(400).json({ error: err });
    return;
  }
  const now = nowSec();
  user.password_hash = hashPassword(nextPw);
  user.must_change_password = 0;
  user.min_session_ts = now;
  secLog(db, clientIp(req), 'password_change', 'Changement par utilisateur', user.id);
  await saveDb(db);

  const token = signSessionToken(user.id, passwordVersion(user.password_hash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  res.json({ ok: true });
}

export async function subscribePush(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;

  const endpoint = String(req.body?.endpoint || '').trim();
  const p256dh = String(req.body?.keys?.p256dh || '').trim();
  const auth = String(req.body?.keys?.auth || '').trim();

  let endpointOk = false;
  try {
    const parsed = new URL(endpoint);
    endpointOk = parsed.protocol === 'https:' && endpoint.length <= 1000;
  } catch {
    endpointOk = false;
  }

  if (!endpointOk || !p256dh || !auth || p256dh.length > 300 || auth.length > 300) {
    res.status(400).json({ error: 'Abonnement push invalide.' });
    return;
  }

  const now = nowSec();
  const subs = Array.isArray(db.push_subscriptions) ? db.push_subscriptions : [];
  const existing = subs.find((s) => s.endpoint === endpoint);
  const cleaned = subs.filter((s) => s.endpoint !== endpoint);

  cleaned.push({
    id: existing?.id || crypto.randomBytes(8).toString('hex'),
    user_id: user.id,
    endpoint,
    keys: { p256dh, auth },
    user_agent: String(req.headers['user-agent'] || '').slice(0, 200),
    created_at: existing?.created_at || now,
    updated_at: now,
  });

  // Keep at most 10 newest subscriptions per user
  const mySubs = cleaned.filter((s) => s.user_id === user.id).sort((a, b) => b.updated_at - a.updated_at);
  const dropIds = new Set(mySubs.slice(10).map((s) => s.id));
  db.push_subscriptions = dropIds.size > 0 ? cleaned.filter((s) => !dropIds.has(s.id)) : cleaned;

  await saveDb(db);
  res.json({ ok: true });
}

export async function unsubscribePush(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const endpoint = String(req.body?.endpoint || '').trim();
  const all = req.body?.all === true;

  if (Array.isArray(db.push_subscriptions)) {
    if (all) {
      db.push_subscriptions = db.push_subscriptions.filter((s) => s.user_id !== user.id);
    } else if (endpoint) {
      db.push_subscriptions = db.push_subscriptions.filter(
        (s) => !(s.user_id === user.id && s.endpoint === endpoint)
      );
    }
    await saveDb(db);
  }
  res.json({ ok: true });
}

export async function testPush(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;

  const result = await sendDirectPushToUser(db, user.id, {
    title: 'Test · ESTM Entraide',
    body: "Les notifications s'affichent sur ton appareil même lorsque l'application est fermée.",
    url: '/?page=notifications',
    tag: `estm-test-${Date.now()}`,
  });
  if (result.pruned) {
    await saveDb(db, { skipPushFlush: true });
  }
  res.json({ ok: true, sent: result.sent, failed: result.failed });
}
