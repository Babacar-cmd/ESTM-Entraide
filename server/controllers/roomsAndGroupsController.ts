import type { Request, Response } from 'express';
import { type DbState, type DbUser, nextId, saveDb } from '../models/databaseModel.ts';
import {
  auditLog,
  canModerate,
  notifyMerge,
  notifyUser,
  nowSec,
  validateAndBuildStoredFile,
} from '../models/domainModel.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

export function canAccessScope(db: DbState, user: DbUser, space: string, scope: string): boolean {
  if (scope === `promo:${space}`) return true;
  if (scope.startsWith('sub:')) {
    const sid = Number(scope.slice(4));
    const sub = db.subjects.find((s) => s.id === sid);
    return Boolean(sub && (sub.level === space || user.role === 'admin'));
  }
  if (scope.startsWith('grp:')) {
    const gid = Number(scope.slice(4));
    const g = db.workgroups.find((x) => x.id === gid);
    if (!g) return false;
    if (g.level !== space && user.role !== 'admin') return false;
    return (
      g.visibility === 'open' ||
      user.role === 'admin' ||
      db.group_members.some((m) => m.group_id === gid && m.user_id === user.id) ||
      db.group_invites.some((i) => i.group_id === gid && i.user_id === user.id)
    );
  }
  return false;
}

function sanitizeTeamsUrl(raw: unknown): string | null {
  const s = String(raw || '').trim().slice(0, 400);
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (host === 'teams.microsoft.com' || host === 'teams.live.com' || host.endsWith('.teams.microsoft.com')) {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function mapWorkgroup(db: DbState, g: DbState['workgroups'][number], viewerId: number) {
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const members = db.group_members
    .filter((m) => m.group_id === g.id)
    .map((m) => {
      const mu = userMap.get(m.user_id);
      const email = mu?.email?.toLowerCase() || '';
      return {
        id: m.user_id,
        name: mu?.name || 'Membre',
        klass: mu?.klass || '',
        teams_email: email.endsWith('@estm.edu.sn') ? email : '',
      };
    });
  const invited_ids = db.group_invites.filter((i) => i.group_id === g.id).map((i) => i.user_id);
  const tasks = db.tasks.filter((t) => t.group_id === g.id).sort((a, b) => a.id - b.id);
  return {
    ...g,
    teams_url: g.teams_url || '',
    owner_name: userMap.get(g.owner_id)?.name || 'Étudiant',
    members,
    invited_ids,
    tasks,
    is_member: members.some((m) => m.id === viewerId),
    is_invited: invited_ids.includes(viewerId),
  };
}

export async function listMessages(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const scope = String(req.query.scope || `promo:${space}`);
  const since = Number(req.query.since || 0);
  if (!canAccessScope(db, user, space, scope)) {
    res.status(403).json({ error: 'Salon non autorisé.' });
    return;
  }
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const items = db.messages
    .filter((m) => m.scope === scope && m.id > since)
    .sort((a, b) => a.id - b.id)
    .slice(-100)
    .map((m) => {
      const au = userMap.get(m.user_id);
      return {
        ...m,
        user_name: au?.name || 'Membre',
        user_klass: au?.klass || '',
        files: db.files.filter((f) => f.owner_type === 'message' && Number(f.owner_id) === m.id).map(({ data_base64: _, ...rest }) => rest),
      };
    });
  res.json({ items });
}

export async function createMessage(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const scope = String(req.body?.scope || `promo:${space}`);
  if (!canAccessScope(db, user, space, scope)) {
    res.status(403).json({ error: 'Salon non autorisé.' });
    return;
  }
  const body = String(req.body?.body || '').trim().slice(0, 4000);
  const uploads = Array.isArray(req.body?.files) ? req.body.files.slice(0, 3) : [];
  if (!body && uploads.length === 0) {
    res.status(400).json({ error: 'Écris un message ou joins un fichier.' });
    return;
  }
  const mid = nextId(db, 'messages');
  const builtFiles = [];
  for (const u of uploads) {
    const r = validateAndBuildStoredFile(u, 'message', mid, user.id, ['image', 'video', 'doc']);
    if (r.error) {
      res.status(400).json({ error: r.error });
      return;
    }
    if (r.file) builtFiles.push(r.file);
  }

  db.messages.push({ id: mid, scope, user_id: user.id, body, created_at: nowSec() });
  db.files.push(...builtFiles);

  if (scope.startsWith('grp:')) {
    const gid = Number(scope.slice(4));
    const g = db.workgroups.find((x) => x.id === gid);
    const ids = db.group_members.filter((m) => m.group_id === gid && m.user_id !== user.id).map((m) => m.user_id);
    if (g && ids.length) {
      notifyMerge(db, ids, 'group_msg', `/?page=groups&id=${gid}`, (n) => [
        n === 1 ? `Nouveau message · ${g.name}` : `${n} messages · ${g.name}`,
        `${user.name} : ${body || 'Fichier partagé'}`,
      ]);
    }
  }
  await saveDb(db);
  res.json({ ok: true, id: mid });
}

export async function deleteMessage(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const mid = Number(req.params.id);
  const m = db.messages.find((x) => x.id === mid);
  if (!m || (m.user_id !== user.id && !canModerate(user, space))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (m.user_id !== user.id) auditLog(db, user, 'delete_message', m.body.slice(0, 80), space);
  db.messages = db.messages.filter((x) => x.id !== mid);
  db.files = db.files.filter((f) => !(f.owner_type === 'message' && Number(f.owner_id) === mid));
  await saveDb(db);
  res.json({ ok: true });
}

export async function listGroups(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const items = db.workgroups
    .filter((g) => g.level === space)
    .filter(
      (g) =>
        g.visibility === 'open' ||
        user.role === 'admin' ||
        db.group_members.some((m) => m.group_id === g.id && m.user_id === user.id) ||
        db.group_invites.some((i) => i.group_id === g.id && i.user_id === user.id)
    )
    .sort((a, b) => b.created_at - a.created_at)
    .map((g) => mapWorkgroup(db, g, user.id));
  res.json({ items });
}

export async function createGroup(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const name = String(req.body?.name || '').trim().slice(0, 100);
  const goal = String(req.body?.goal || '').trim().slice(0, 500);
  const deadline = String(req.body?.deadline || '').trim().slice(0, 30);
  const subject_id = req.body?.subject_id ? Number(req.body.subject_id) : null;
  const visibility = req.body?.visibility === 'private' ? 'private' : 'open';
  const inviteIds: number[] = Array.isArray(req.body?.invite_ids) ? req.body.invite_ids.map(Number).filter(Boolean) : [];
  const teamsUrl = sanitizeTeamsUrl(req.body?.teams_url);
  if (teamsUrl === null) {
    res.status(400).json({ error: 'Lien Teams invalide (il doit commencer par https://teams.microsoft.com/...).' });
    return;
  }

  if (name.length < 2) {
    res.status(400).json({ error: 'Donne un nom au groupe.' });
    return;
  }
  const now = nowSec();
  const gid = nextId(db, 'workgroups');
  db.workgroups.push({
    id: gid,
    name,
    subject_id,
    goal,
    deadline,
    teams_url: teamsUrl,
    owner_id: user.id,
    level: space,
    visibility,
    created_at: now,
  });
  db.group_members.push({ group_id: gid, user_id: user.id, joined_at: now });

  for (const uid of inviteIds) {
    if (uid === user.id) continue;
    if (!db.users.some((u) => u.id === uid && u.status === 'active')) continue;
    db.group_invites.push({ group_id: gid, user_id: uid, invited_by: user.id, created_at: now });
    notifyUser(db, uid, 'group_invite', `Invitation : ${name}`, `${user.name} t'invite à rejoindre ce groupe de travail.`, `/?page=groups&id=${gid}`);
  }
  await saveDb(db);
  res.json({ ok: true, id: gid });
}

export async function joinGroup(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const gid = Number(req.params.id);
  const g = db.workgroups.find((x) => x.id === gid);
  if (!g || (g.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Groupe introuvable.' });
    return;
  }
  const invited = db.group_invites.some((i) => i.group_id === gid && i.user_id === user.id);
  if (g.visibility === 'private' && !invited && user.role !== 'admin') {
    res.status(403).json({ error: 'Ce groupe est privé (sur invitation).' });
    return;
  }
  if (!db.group_members.some((m) => m.group_id === gid && m.user_id === user.id)) {
    db.group_members.push({ group_id: gid, user_id: user.id, joined_at: nowSec() });
    if (g.owner_id !== user.id) {
      notifyUser(
        db,
        g.owner_id,
        'group_join',
        `Nouveau membre · ${g.name}`,
        `${user.name} a rejoint ton groupe de travail.`,
        `/?page=groups&id=${gid}`
      );
    }
  }
  db.group_invites = db.group_invites.filter((i) => !(i.group_id === gid && i.user_id === user.id));
  await saveDb(db);
  res.json({ ok: true });
}

export async function leaveGroup(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const gid = Number(req.params.id);
  db.group_members = db.group_members.filter((m) => !(m.group_id === gid && m.user_id === user.id));
  await saveDb(db);
  res.json({ ok: true });
}

export async function inviteGroup(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const gid = Number(req.params.id);
  const g = db.workgroups.find((x) => x.id === gid);
  if (
    !g ||
    (g.level !== space && user.role !== 'admin') ||
    (g.owner_id !== user.id && user.role !== 'admin' && !db.group_members.some((m) => m.group_id === gid && m.user_id === user.id))
  ) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const uid = Number(req.body?.user_id);
  const targetUser = db.users.find((u) => u.id === uid && u.status === 'active' && u.pending_approval !== 1);
  if (!uid || !targetUser || (targetUser.level !== g.level && user.role !== 'admin') || db.group_members.some((m) => m.group_id === gid && m.user_id === uid)) {
    res.status(400).json({ error: 'Membre déjà présent ou invalide.' });
    return;
  }
  if (!db.group_invites.some((i) => i.group_id === gid && i.user_id === uid)) {
    db.group_invites.push({ group_id: gid, user_id: uid, invited_by: user.id, created_at: nowSec() });
    notifyUser(db, uid, 'group_invite', `Invitation : ${g.name}`, `${user.name} t'invite dans ce groupe.`, `/?page=groups&id=${gid}`);
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function createGroupTask(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const gid = Number(req.params.id);
  const grp = db.workgroups.find((x) => x.id === gid);
  if (!grp || (grp.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Groupe introuvable.' });
    return;
  }
  if (!db.group_members.some((m) => m.group_id === gid && m.user_id === user.id) && user.role !== 'admin') {
    res.status(403).json({ error: 'Rejoins le groupe pour ajouter des tâches.' });
    return;
  }
  const text = String(req.body?.text || '').trim().slice(0, 200);
  if (text.length < 2) {
    res.status(400).json({ error: 'Tâche trop courte.' });
    return;
  }
  db.tasks.push({ id: nextId(db, 'tasks'), group_id: gid, text, done: 0, created_at: nowSec() });
  const memberIds = db.group_members.filter((m) => m.group_id === gid && m.user_id !== user.id).map((m) => m.user_id);
  if (memberIds.length > 0) {
    notifyMerge(db, memberIds, 'group_task', `/?page=groups&id=${gid}`, (n) => [
      n === 1 ? `Nouvelle tâche · ${grp.name}` : `${n} nouvelles tâches · ${grp.name}`,
      `${user.name} : ${text}`,
    ]);
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function toggleGroupTask(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const gid = Number(req.params.id);
  const tid = Number(req.params.tid);
  const grp = db.workgroups.find((x) => x.id === gid);
  if (!grp || (grp.level !== space && user.role !== 'admin')) {
    res.status(404).json({ error: 'Groupe introuvable.' });
    return;
  }
  if (!db.group_members.some((m) => m.group_id === gid && m.user_id === user.id) && user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const t = db.tasks.find((x) => x.id === tid && x.group_id === gid);
  if (t) t.done = t.done === 1 ? 0 : 1;
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteGroup(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const gid = Number(req.params.id);
  const g = db.workgroups.find((x) => x.id === gid);
  if (!g || (g.owner_id !== user.id && !canModerate(user, g.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.workgroups = db.workgroups.filter((x) => x.id !== gid);
  db.group_members = db.group_members.filter((m) => m.group_id !== gid);
  db.group_invites = db.group_invites.filter((i) => i.group_id !== gid);
  db.tasks = db.tasks.filter((t) => t.group_id !== gid);
  const msgIds = new Set(db.messages.filter((m) => m.scope === `grp:${gid}`).map((m) => m.id));
  db.messages = db.messages.filter((m) => m.scope !== `grp:${gid}`);
  db.files = db.files.filter((f) => !(f.owner_type === 'message' && msgIds.has(Number(f.owner_id))));
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateGroupTeams(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const gid = Number(req.params.id);
  const g = db.workgroups.find((x) => x.id === gid);
  if (!g || (g.owner_id !== user.id && !canModerate(user, g.level))) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const teamsUrl = sanitizeTeamsUrl(req.body?.teams_url);
  if (teamsUrl === null) {
    res.status(400).json({ error: 'Lien Teams invalide (il doit commencer par https://teams.microsoft.com/...).' });
    return;
  }
  g.teams_url = teamsUrl;
  await saveDb(db);
  res.json({ ok: true, teams_url: teamsUrl });
}

