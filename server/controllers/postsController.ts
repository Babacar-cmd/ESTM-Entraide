import type { Request, Response } from 'express';
import { type DbState, nextId, saveDb } from '../models/databaseModel.ts';
import {
  auditLog,
  canModerate,
  isStaffOk,
  notifyMerge,
  notifySpace,
  notifyUser,
  nowSec,
  promoName,
  validateAndBuildStoredFile,
} from '../models/domainModel.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

function mapPost(db: DbState, p: DbState['posts'][number], viewerId: number, includeReplies = false) {
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const au = userMap.get(p.user_id);
  const replies = includeReplies
    ? db.replies
        .filter((r) => r.post_id === p.id)
        .sort((a, b) => a.id - b.id)
        .map((r) => {
          const ru = userMap.get(r.user_id);
          return {
            ...r,
            user_name: ru?.name || 'Étudiant',
            user_klass: ru?.klass || '',
            likes_count: db.likes.filter((l) => l.target_type === 'reply' && l.target_id === r.id).length,
            liked: db.likes.some((l) => l.target_type === 'reply' && l.target_id === r.id && l.user_id === viewerId),
          };
        })
    : undefined;

  return {
    ...p,
    user_name: au?.name || 'Étudiant',
    user_klass: au?.klass || '',
    replies_count: db.replies.filter((r) => r.post_id === p.id).length,
    likes_count: db.likes.filter((l) => l.target_type === 'post' && l.target_id === p.id).length,
    liked: db.likes.some((l) => l.target_type === 'post' && l.target_id === p.id && l.user_id === viewerId),
    files: db.files.filter((f) => f.owner_type === 'resource' && Number(f.owner_id) === p.id).map(({ data_base64: _, ...rest }) => rest),
    replies,
  };
}

export async function listPosts(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const type = String(req.query.type || '');
  const subjectId = req.query.subject_id ? Number(req.query.subject_id) : null;
  const status = String(req.query.status || 'all');
  const q = String(req.query.q || '').trim().toLowerCase();

  const items = db.posts
    .filter((p) => {
      if (p.level !== space) return false;
      if (type === 'resource') return p.type === 'resource';
      if (type === 'question') return p.type === 'question';
      if (type === 'discussion') return p.type === 'discussion';
      if (type === 'help') return p.type === 'question' || p.type === 'discussion';
      return true;
    })
    .filter((p) => (!subjectId ? true : p.subject_id === subjectId))
    .filter((p) => {
      if (status === 'open') return p.type === 'question' && p.solved === 0;
      if (status === 'solved') return p.type === 'question' && p.solved === 1;
      if (status === 'discussion') return p.type === 'discussion';
      return true;
    })
    .filter((p) => (!q ? true : p.title.toLowerCase().includes(q) || p.body.toLowerCase().includes(q)))
    .sort((a, b) => b.pinned - a.pinned || b.created_at - a.created_at || b.id - a.id)
    .map((p) => mapPost(db, p, user.id, false));

  res.json({ items });
}

export async function getPost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || (p.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Publication introuvable.' });
    return;
  }
  res.json({ post: mapPost(db, p, user.id, true) });
}

export async function createPost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  if (isStaffOk(user)) {
    res.status(403).json({ error: 'Réservé aux promotions étudiantes.' });
    return;
  }
  const type = (['question', 'discussion', 'resource'].includes(req.body?.type) ? req.body.type : 'question') as
    | 'question'
    | 'discussion'
    | 'resource';
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 6000);
  const rawUrl = String(req.body?.url || '').trim().slice(0, 500);
  const subject_id = req.body?.subject_id ? Number(req.body.subject_id) : null;
  const uploads = Array.isArray(req.body?.files) ? req.body.files.slice(0, 3) : [];

  if (title.length < 3) {
    res.status(400).json({ error: 'Donne un titre (3 caractères minimum).' });
    return;
  }
  if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    res.status(400).json({ error: 'Le lien doit commencer par http:// ou https://' });
    return;
  }
  if (type === 'resource' && !body && !rawUrl && uploads.length === 0) {
    res.status(400).json({ error: 'Ajoute un fichier, un lien ou une description.' });
    return;
  }

  const pid = nextId(db, 'posts');
  const builtFiles = [];
  for (const u of uploads) {
    const r = validateAndBuildStoredFile(u, 'resource', pid, user.id, ['image', 'video', 'doc']);
    if (r.error) {
      res.status(400).json({ error: r.error });
      return;
    }
    if (r.file) builtFiles.push(r.file);
  }

  db.posts.push({
    id: pid,
    user_id: user.id,
    type,
    subject_id,
    title,
    body,
    url: rawUrl,
    solved: 0,
    accepted_reply_id: null,
    pinned: 0,
    level: space,
    created_at: nowSec(),
  });
  db.files.push(...builtFiles);

  if (type === 'question') {
    notifySpace(
      db,
      space,
      user.id,
      'post',
      `Nouvelle question · ${promoName(db, space)}`,
      `${user.name} : ${title}`,
      `/?page=help&post=${pid}`
    );
  } else if (type === 'discussion') {
    notifySpace(
      db,
      space,
      user.id,
      'post',
      `Nouvelle discussion · ${promoName(db, space)}`,
      `${user.name} : ${title}`,
      `/?page=help&post=${pid}`
    );
  } else if (type === 'resource') {
    notifySpace(
      db,
      space,
      user.id,
      'resource',
      `Nouvelle ressource · ${promoName(db, space)}`,
      `${user.name} a partagé « ${title} »`,
      `/?page=resources`
    );
  }
  await saveDb(db);
  res.json({ ok: true, id: pid });
}

export async function updatePost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || (p.user_id !== user.id && !canModerate(user, p.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 6000);
  if (title.length < 3) {
    res.status(400).json({ error: 'Titre requis.' });
    return;
  }
  p.title = title;
  p.body = body;
  if (req.body?.url !== undefined) {
    const nextUrl = String(req.body.url || '').trim().slice(0, 500);
    if (nextUrl && !/^https?:\/\//i.test(nextUrl)) {
      res.status(400).json({ error: 'Le lien doit commencer par http:// ou https://' });
      return;
    }
    p.url = nextUrl;
  }
  if (req.body?.subject_id !== undefined) {
    p.subject_id = req.body.subject_id ? Number(req.body.subject_id) : null;
  }
  if (p.user_id !== user.id) auditLog(db, user, 'edit_post', title, p.level);
  await saveDb(db);
  res.json({ ok: true });
}

export async function deletePost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || (p.user_id !== user.id && !canModerate(user, p.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (p.user_id !== user.id) auditLog(db, user, 'delete_post', p.title, p.level);
  db.posts = db.posts.filter((x) => x.id !== pid);
  const replyIds = new Set(db.replies.filter((r) => r.post_id === pid).map((r) => r.id));
  db.replies = db.replies.filter((r) => r.post_id !== pid);
  db.likes = db.likes.filter((l) => !((l.target_type === 'post' && l.target_id === pid) || (l.target_type === 'reply' && replyIds.has(l.target_id))));
  db.files = db.files.filter((f) => !(f.owner_type === 'resource' && Number(f.owner_id) === pid));
  await saveDb(db);
  res.json({ ok: true });
}

export async function replyPost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || (p.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Publication introuvable.' });
    return;
  }
  const body = String(req.body?.body || '').trim().slice(0, 5000);
  if (body.length < 2) {
    res.status(400).json({ error: 'Écris une réponse.' });
    return;
  }
  const rid = nextId(db, 'replies');
  db.replies.push({ id: rid, post_id: pid, user_id: user.id, body, created_at: nowSec() });
  if (p.user_id !== user.id) {
    notifyMerge(db, [p.user_id], 'reply', `/?page=help&post=${pid}`, (n) => [
      n === 1 ? `Réponse à « ${p.title} »` : `${n} nouvelles réponses`,
      `${user.name} : ${body.slice(0, 100)}`,
    ]);
  }
  await saveDb(db);
  res.json({ ok: true, id: rid });
}

export async function deleteReply(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const rid = Number(req.params.id);
  const r = db.replies.find((x) => x.id === rid);
  const p = r ? db.posts.find((x) => x.id === r.post_id) : null;
  if (!r || !p || (r.user_id !== user.id && !canModerate(user, p.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.replies = db.replies.filter((x) => x.id !== rid);
  if (p.accepted_reply_id === rid) {
    p.accepted_reply_id = null;
    p.solved = 0;
  }
  db.likes = db.likes.filter((l) => !(l.target_type === 'reply' && l.target_id === rid));
  await saveDb(db);
  res.json({ ok: true });
}

export async function acceptReply(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || (p.user_id !== user.id && !canModerate(user, p.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const replyId = Number(req.body?.reply_id);
  const r = db.replies.find((x) => x.id === replyId && x.post_id === pid);
  if (!r) {
    res.status(404).json({ error: 'Réponse introuvable.' });
    return;
  }
  if (p.accepted_reply_id === replyId) {
    p.accepted_reply_id = null;
    p.solved = 0;
  } else {
    p.accepted_reply_id = replyId;
    p.solved = 1;
    if (r.user_id !== user.id) {
      notifyUser(db, r.user_id, 'accepted', 'Ta réponse a été retenue !', `Pour « ${p.title} »`, `/?page=help&post=${pid}`);
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function pinPost(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const pid = Number(req.params.id);
  const p = db.posts.find((x) => x.id === pid);
  if (!p || !canModerate(user, p.level)) {
    res.status(403).json({ error: 'Réservé aux modérateurs.' });
    return;
  }
  p.pinned = p.pinned === 1 ? 0 : 1;
  auditLog(db, user, p.pinned ? 'pin_post' : 'unpin_post', p.title, p.level);
  await saveDb(db);
  res.json({ ok: true });
}

export async function toggleLike(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const targetType = String(req.body?.target_type || '');
  const targetId = Number(req.body?.target_id);
  if (!['post', 'reply'].includes(targetType) || !targetId) {
    res.status(400).json({ error: 'Invalide.' });
    return;
  }
  const targetPost =
    targetType === 'post'
      ? db.posts.find((p) => p.id === targetId)
      : (() => {
          const rep = db.replies.find((r) => r.id === targetId);
          return rep ? db.posts.find((p) => p.id === rep.post_id) : undefined;
        })();
  if (!targetPost || (targetPost.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Publication introuvable.' });
    return;
  }
  const exists = db.likes.some((l) => l.user_id === user.id && l.target_type === targetType && l.target_id === targetId);
  if (exists) {
    db.likes = db.likes.filter((l) => !(l.user_id === user.id && l.target_type === targetType && l.target_id === targetId));
  } else {
    db.likes.push({ user_id: user.id, target_type: targetType, target_id: targetId });
  }
  await saveDb(db);
  res.json({ ok: true, liked: !exists });
}
