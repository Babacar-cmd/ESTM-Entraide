import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  ADM,
  type AiChatMeta,
  type DbState,
  type DbStoredFile,
  type DbUser,
  type DeskType,
  nextId,
} from './databaseModel.ts';
import { queuePushNotification } from './webPushModel.ts';

export const ALLOWED_UPLOAD_TYPES: Record<string, { kind: 'image' | 'video' | 'doc'; mime: string }> = {
  jpg: { kind: 'image', mime: 'image/jpeg' },
  jpeg: { kind: 'image', mime: 'image/jpeg' },
  png: { kind: 'image', mime: 'image/png' },
  gif: { kind: 'image', mime: 'image/gif' },
  webp: { kind: 'image', mime: 'image/webp' },
  mp4: { kind: 'video', mime: 'video/mp4' },
  m4v: { kind: 'video', mime: 'video/mp4' },
  mov: { kind: 'video', mime: 'video/quicktime' },
  webm: { kind: 'video', mime: 'video/webm' },
  pdf: { kind: 'doc', mime: 'application/pdf' },
  doc: { kind: 'doc', mime: 'application/msword' },
  xls: { kind: 'doc', mime: 'application/vnd.ms-excel' },
  ppt: { kind: 'doc', mime: 'application/vnd.ms-powerpoint' },
  docx: { kind: 'doc', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xlsx: { kind: 'doc', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  pptx: { kind: 'doc', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  txt: { kind: 'doc', mime: 'text/plain' },
  csv: { kind: 'doc', mime: 'text/csv' },
  md: { kind: 'doc', mime: 'text/plain' },
  zip: { kind: 'doc', mime: 'application/zip' },
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function cleanFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() || 'fichier';
  const cleaned = base.replace(/[\x00-\x1f\x7f"<>|*?:]+/g, '').trim();
  return cleaned === '' ? 'fichier' : cleaned.slice(0, 120);
}

export function validateAndBuildStoredFile(
  input: { name: string; data_base64: string },
  owner_type: DbStoredFile['owner_type'],
  owner_id: number | string,
  user_id: number,
  allowedKinds?: Array<'image' | 'video' | 'doc'>,
  onlyExt?: string
): { file?: DbStoredFile; error?: string } {
  const name = cleanFilename(input.name || 'fichier');
  const ext = (name.split('.').pop() || '').toLowerCase();
  const meta = ALLOWED_UPLOAD_TYPES[ext];
  if (!meta) {
    return { error: `« ${name} » : format non accepté (images, vidéos MP4/WebM/MOV, PDF, Office, texte, ZIP).` };
  }
  if (onlyExt && ext !== onlyExt) {
    return { error: `Le fichier doit être au format ${onlyExt.toUpperCase()}.` };
  }
  if (allowedKinds && !allowedKinds.includes(meta.kind)) {
    return { error: `« ${name} » : ce type de fichier n'est pas autorisé ici.` };
  }
  const rawBase64 = (input.data_base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!rawBase64) {
    return { error: `« ${name} » est vide.` };
  }
  let buf: Buffer;
  try {
    buf = Buffer.from(rawBase64, 'base64');
  } catch {
    return { error: `« ${name} » est illisible.` };
  }
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
    return { error: `« ${name} » dépasse la limite de 5 Mo.` };
  }
  if (!sniffMagic(buf, ext)) {
    return { error: `« ${name} » ne correspond pas à son extension.` };
  }

  return {
    file: {
      id: crypto.randomBytes(12).toString('hex'),
      owner_type,
      owner_id,
      user_id,
      name,
      ext,
      mime: meta.mime,
      kind: meta.kind,
      size: buf.length,
      data_base64: buf.toString('base64'),
      created_at: Math.floor(Date.now() / 1000),
    },
  };
}

function sniffMagic(buf: Buffer, ext: string): boolean {
  if (buf.length < 4 && !['txt', 'csv', 'md'].includes(ext)) return false;
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'png':
      return buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    case 'gif':
      return buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a';
    case 'webp':
      return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'mp4':
    case 'm4v':
    case 'mov':
      return buf.length >= 8 && ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(buf.subarray(4, 8).toString('ascii'));
    case 'webm':
      return buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case 'pdf':
      return buf.subarray(0, 1024).toString('latin1').includes('%PDF-');
    case 'doc':
    case 'xls':
    case 'ppt':
      return buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    case 'docx':
    case 'xlsx':
    case 'pptx':
    case 'zip':
      return buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    case 'txt':
    case 'csv':
    case 'md':
      return !buf.subarray(0, 4096).includes(0);
    default:
      return false;
  }
}

export function waNumber(raw: string): string | null {
  let d = raw.replace(/\D+/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('7')) d = '221' + d;
  return d.length >= 8 && d.length <= 15 && !d.startsWith('0') ? d : null;
}

export function waDisplay(n: string): string {
  if (n.length === 12 && n.startsWith('221')) {
    return `+221 ${n.slice(3, 5)} ${n.slice(5, 8)} ${n.slice(8, 10)} ${n.slice(10, 12)}`;
  }
  return `+${n}`;
}

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

export function secLog(db: DbState, ip: string, kind: string, detail = '', user_id = 0): void {
  const ts = nowSec();
  db.security_log.push({
    id: nextId(db, 'security_log'),
    ts,
    ip,
    kind,
    detail: detail.slice(0, 200),
    user_id,
  });
  if (db.security_log.length > 1000) {
    db.security_log = db.security_log.slice(-800);
  }
}

export function auditLog(db: DbState, actor: DbUser, action: string, detail = '', promo = ''): void {
  if (actor.role !== 'manager') return;
  db.audit_log.push({
    id: nextId(db, 'audit_log'),
    actor_id: actor.id,
    actor_name: actor.name,
    promo: promo || actor.level,
    action,
    detail: detail.slice(0, 300),
    created_at: nowSec(),
  });
}

export function notifyUser(db: DbState, user_id: number, kind: string, title: string, body: string, url: string): void {
  const id = nextId(db, 'notifications');
  const safeTitle = title.slice(0, 120);
  const safeBody = body.slice(0, 200);
  db.notifications.push({
    id,
    user_id,
    kind,
    title: safeTitle,
    body: safeBody,
    url,
    created_at: nowSec(),
    read_at: 0,
    n: 1,
  });
  queuePushNotification(db, { userId: user_id, notifId: id, title: safeTitle, body: safeBody, url, kind });
}

export function notifyMerge(
  db: DbState,
  ids: number[],
  kind: string,
  url: string,
  textFn: (n: number) => [string, string]
): void {
  const now = nowSec();
  for (const uid of ids) {
    const existing = db.notifications.find((n) => n.user_id === uid && n.kind === kind && n.url === url && n.read_at === 0);
    if (existing) {
      const [t, b] = textFn(existing.n + 1);
      existing.n += 1;
      existing.title = t.slice(0, 120);
      existing.body = b.slice(0, 200);
      existing.created_at = now;
      queuePushNotification(db, {
        userId: uid,
        notifId: existing.id,
        title: existing.title,
        body: existing.body,
        url,
        kind,
      });
    } else {
      const [t, b] = textFn(1);
      const id = nextId(db, 'notifications');
      const safeTitle = t.slice(0, 120);
      const safeBody = b.slice(0, 200);
      db.notifications.push({
        id,
        user_id: uid,
        kind,
        title: safeTitle,
        body: safeBody,
        url,
        created_at: now,
        read_at: 0,
        n: 1,
      });
      queuePushNotification(db, { userId: uid, notifId: id, title: safeTitle, body: safeBody, url, kind });
    }
  }
}

export function notifyEveryone(db: DbState, exceptId: number, kind: string, title: string, body: string, url: string): void {
  const now = nowSec();
  const safeTitle = title.slice(0, 120);
  const safeBody = body.slice(0, 200);
  for (const u of db.users) {
    if (u.status === 'active' && u.id !== exceptId) {
      const id = nextId(db, 'notifications');
      db.notifications.push({
        id,
        user_id: u.id,
        kind,
        title: safeTitle,
        body: safeBody,
        url,
        created_at: now,
        read_at: 0,
        n: 1,
      });
      queuePushNotification(db, { userId: u.id, notifId: id, title: safeTitle, body: safeBody, url, kind });
    }
  }
}

export function notifySpace(db: DbState, promo: string, exceptId: number, kind: string, title: string, body: string, url: string): void {
  const now = nowSec();
  const safeTitle = title.slice(0, 120);
  const safeBody = body.slice(0, 200);
  for (const u of db.users) {
    if (u.level === promo && u.status === 'active' && u.id !== exceptId) {
      const id = nextId(db, 'notifications');
      db.notifications.push({
        id,
        user_id: u.id,
        kind,
        title: safeTitle,
        body: safeBody,
        url,
        created_at: now,
        read_at: 0,
        n: 1,
      });
      queuePushNotification(db, { userId: u.id, notifId: id, title: safeTitle, body: safeBody, url, kind });
    }
  }
}

function fireNotifOnce(db: DbState, key: string, now: number): boolean {
  if (db.notif_once.some((x) => x.k === key)) return false;
  db.notif_once.push({ k: key, created_at: now });
  if (db.notif_once.length > 2000) {
    db.notif_once = db.notif_once.slice(-1500);
  }
  return true;
}

let lastSweepRunAt = 0;
const SWEEP_MIN_INTERVAL_MS = 45_000;

export function runNotificationSweeps(db: DbState, force = false): boolean {
  if (!db.users.some((u) => u.status === 'active')) return false;
  const nowMs = Date.now();
  if (!force && nowMs - lastSweepRunAt < SWEEP_MIN_INTERVAL_MS) {
    return false;
  }
  lastSweepRunAt = nowMs;
  const now = nowSec();
  let changed = false;

  // 1. Agenda event reminders (24h window via events.reminded)
  for (const ev of db.events) {
    if (ev.reminded === 0 && ev.starts_at > now && ev.starts_at <= now + 86400) {
      ev.reminded = 1;
      const dtLabel = new Date(ev.starts_at * 1000).toLocaleString('fr-FR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      notifyEveryone(
        db,
        0,
        'agenda',
        `Rappel agenda : ${ev.title}`,
        `${dtLabel}${ev.place ? ` · ${ev.place}` : ''}`,
        '/?page=agenda'
      );
      changed = true;
    } else if (ev.reminded === 0 && ev.starts_at < now - 86400) {
      ev.reminded = 1;
      changed = true;
    }
  }

  const todayStr = new Date(now * 1000).toISOString().slice(0, 10);
  const tomorrowStr = new Date((now + 86400) * 1000).toISOString().slice(0, 10);

  // 2. Workgroup deadlines due today or tomorrow (once via notif_once)
  for (const g of db.workgroups) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(g.deadline) && (g.deadline === todayStr || g.deadline === tomorrowStr)) {
      if (fireNotifOnce(db, `group_due:${g.id}:${g.deadline}`, now)) {
        const memberIds = db.group_members
          .filter((m) => m.group_id === g.id)
          .map((m) => m.user_id)
          .filter((uid) => db.users.some((u) => u.id === uid && u.status === 'active'));
        for (const uid of memberIds) {
          notifyUser(
            db,
            uid,
            'group_due',
            `Échéance proche : ${g.name}`,
            g.deadline === todayStr ? "L'échéance de ce groupe est aujourd'hui." : `Échéance prévue demain (${g.deadline}).`,
            `/?page=groups&id=${g.id}`
          );
        }
        if (memberIds.length > 0) changed = true;
      }
    }
  }

  // 3. Team tasks due today or tomorrow (once via notif_once)
  for (const t of db.team_tasks) {
    if (t.status !== 'done' && /^\d{4}-\d{2}-\d{2}$/.test(t.due) && (t.due === todayStr || t.due === tomorrowStr)) {
      if (fireNotifOnce(db, `team_due:${t.id}:${t.due}`, now)) {
        const targetIds =
          t.assignee_id > 0
            ? db.users.filter((u) => u.id === t.assignee_id && u.status === 'active').map((u) => u.id)
            : db.users.filter((u) => u.status === 'active' && (u.role === 'admin' || isStaffOk(u))).map((u) => u.id);
        for (const uid of targetIds) {
          notifyUser(
            db,
            uid,
            'team',
            `Tâche à échéance : ${t.title}`,
            t.due === todayStr ? "À traiter aujourd'hui." : `À traiter demain (${t.due}).`,
            '/?page=team'
          );
        }
        if (targetIds.length > 0) changed = true;
      }
    }
  }

  // 4. Open election reminder after 24h for eligible students who haven't voted yet
  for (const el of db.vote_elections) {
    const voteStart = el.opened_at || el.created_at;
    if (el.status === 'open' && now - voteStart >= 86400) {
      if (fireNotifOnce(db, `vote_remind:${el.id}`, now)) {
        const voted = new Set(db.vote_voters.filter((v) => v.election_id === el.id).map((v) => v.user_id));
        const nonVoters = db.users.filter(
          (u) => u.status === 'active' && u.role !== 'admin' && u.role !== 'staff' && !voted.has(u.id)
        );
        for (const stu of nonVoters) {
          notifyUser(
            db,
            stu.id,
            'vote',
            'Rappel : Vote Numérique ouvert',
            `N'oublie pas de voter pour « ${el.title} ».`,
            '/?page=vote'
          );
        }
        if (nonVoters.length > 0) changed = true;
      }
    }
  }

  return changed;
}


export function purgeExpiredShop(db: DbState): void {
  const now = nowSec();
  const expiredIds = new Set(db.shop_items.filter((i) => i.expires_at <= now).map((i) => i.id));
  if (expiredIds.size === 0) return;
  db.shop_items = db.shop_items.filter((i) => !expiredIds.has(i.id));
  db.shop_likes = db.shop_likes.filter((l) => !expiredIds.has(l.item_id));
  db.files = db.files.filter((f) => !(f.owner_type === 'shop' && expiredIds.has(Number(f.owner_id))));
}

export function liftExpiredSuspensions(db: DbState): void {
  const now = nowSec();
  for (const u of db.users) {
    if (u.status === 'suspended' && u.status_until > 0 && u.status_until <= now) {
      u.status = 'active';
      u.status_until = 0;
      u.status_reason = '';
    }
  }
}

export function promoName(db: DbState, code: string): string {
  if (code === ADM) return 'Administration ESTM';
  return db.promotions.find((p) => p.code === code)?.name || code;
}

export function canModerate(u: DbUser, promo: string): boolean {
  return u.role === 'admin' || (u.role === 'manager' && u.level === promo);
}

export function isStaffOk(u: DbUser): boolean {
  return u.role === 'staff' && u.staff_ok === 1;
}

export function deskStaffIds(db: DbState, desk: DeskType): number[] {
  return db.users
    .filter((u) => u.role === 'staff' && u.staff_ok === 1 && u.staff_role === desk && u.status === 'active')
    .map((u) => u.id);
}

export type AcademicCycle = 'licence' | 'master' | null;

export function getRankForPromo(promo?: { level?: string; code?: string } | null): number {
  const level = String(promo?.level || '').trim().toUpperCase();
  const code = String(promo?.code || '').trim().toUpperCase();
  if (/^L1(?:[^A-Z0-9]|$)/.test(level) || /^L1(?:-|$)/.test(code)) return 1;
  if (/^L2(?:[^A-Z0-9]|$)/.test(level) || /^L2(?:-|$)/.test(code)) return 2;
  if (/^L3(?:[^A-Z0-9]|$)/.test(level) || /^L3(?:-|$)/.test(code)) return 3;
  if (/^M1(?:[^A-Z0-9]|$)/.test(level) || /^M1(?:-|$)/.test(code)) return 4;
  if (/^M2(?:[^A-Z0-9]|$)/.test(level) || /^M2(?:-|$)/.test(code)) return 5;
  if (level === 'LICENCE') return 1;
  if (level === 'MASTER') return 4;
  return 0;
}

export function getStudentRank(db: DbState, user: DbUser): number {
  if (user.role !== 'student' && user.role !== 'manager') return 0;
  const promo = db.promotions.find((p) => p.code === user.level);
  return getRankForPromo(promo || { level: user.level, code: user.level });
}

export function getCycleForPromo(promo?: { level?: string; code?: string } | null): AcademicCycle {
  const rank = getRankForPromo(promo);
  if (rank >= 1 && rank <= 3) return 'licence';
  if (rank >= 4 && rank <= 5) return 'master';
  return null;
}

export function getStudentCycle(db: DbState, user: DbUser): AcademicCycle {
  if (user.role !== 'student' && user.role !== 'manager') return null;
  const promo = db.promotions.find((p) => p.code === user.level);
  return getCycleForPromo(promo || { level: user.level, code: user.level });
}

export function officeStats(db: DbState) {
  const now = nowSec();
  const weekAgo = now - 7 * 86400;
  const activeStudents = db.users.filter((u) => (u.role === 'student' || u.role === 'manager') && u.status === 'active');
  const pendAccueil = db.guichet_threads.filter((t) => t.desk === 'accueil' && t.status !== 'done' && t.last_from === 'student').length;
  const pendComm = db.guichet_threads.filter((t) => t.desk === 'communication' && t.status !== 'done' && t.last_from === 'student').length;

  let totalRespSec = 0;
  let respCount = 0;
  for (const t of db.guichet_threads) {
    if (t.created_at < now - 90 * 86400) continue;
    const firstStaff = db.guichet_msgs.find((m) => m.thread_id === t.id && m.from_staff === 1 && m.cancelled_at === 0);
    if (firstStaff && firstStaff.created_at >= t.created_at) {
      totalRespSec += firstStaff.created_at - t.created_at;
      respCount++;
    }
  }
  const avgSec = respCount > 0 ? Math.floor(totalRespSec / respCount) : null;

  const new7Users = db.users.filter((u) => u.role === 'student' && u.created_at > weekAgo);
  const byPromo: Record<string, number> = {};
  for (const u of new7Users) {
    byPromo[u.level] = (byPromo[u.level] || 0) + 1;
  }
  const new7Sub =
    Object.entries(byPromo)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([lvl, n]) => `${n} ${promoName(db, lvl)}`)
      .join(', ') || 'cette semaine';

  const latestEl = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  let voteLabel = 'Aucun scrutin';
  let voteSub = '';
  if (latestEl && latestEl.status !== 'draft') {
    const done = db.vote_voters.filter((v) => v.election_id === latestEl.id).length;
    const elig = activeStudents.length;
    voteLabel = `${done} / ${elig}`;
    voteSub = `${latestEl.status === 'open' ? 'Vote en cours' : 'Vote clos'}${elig > 0 ? `, ${Math.round((done * 100) / elig)} %` : ''}`;
  } else if (latestEl) {
    voteLabel = 'En préparation';
  }

  return {
    pend_accueil: String(pendAccueil),
    pend_communication: String(pendComm),
    avg: avgSec === null ? '-' : humanSpan(avgSec),
    new7: String(new7Users.length),
    new7_sub: new7Sub,
    vote: voteLabel,
    vote_sub: voteSub,
  };
}

function humanSpan(sec: number): string {
  if (sec < 60) return '< 1 min';
  if (sec < 3600) return `${Math.floor(sec / 60)} min`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;
  return `${Math.floor(sec / 86400)} j ${Math.floor((sec % 86400) / 3600)} h`;
}

function normText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, ' ');
}

function tokenize(s: string): string[] {
  const stop = new Set([
    'les', 'des', 'une', 'est', 'que', 'qui', 'quoi', 'pour', 'dans', 'sur', 'par', 'avec', 'mon', 'ton', 'son',
    'pas', 'plus', 'comment', 'quand', 'peux', 'puis', 'veux', 'voudrais', 'faire', 'fait', 'aux', 'ces', 'cet',
    'cette', 'nous', 'vous', 'sont', 'etre', 'avoir', 'bonjour', 'merci', 'svp', 'pourquoi',
  ]);
  return Array.from(
    new Set(
      normText(s)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !stop.has(w))
        .map((w) => (w.length > 5 ? w.slice(0, -1) : w))
    )
  );
}

function truncateExcerpt(raw: string, maxLen = 170): string {
  const cleaned = raw.replace(/```[\s\S]*?```/g, '[extrait de code]').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function scoreTokens(qw: string[], fields: Array<[string, number]>): number {
  let sc = 0;
  for (const [text, weight] of fields) {
    const norm = normText(text);
    if (!norm) continue;
    for (const w of qw) {
      if (norm.includes(w)) sc += weight;
    }
  }
  return sc;
}

export interface AssistantReplyResult {
  answer: string;
  meta: AiChatMeta;
}

interface GeminiAssistantJson {
  subject_id?: number;
  is_unknown?: boolean;
  is_exercise_guidance?: boolean;
  answer?: string;
  cited_sources?: string[];
  recommended_question_ids?: number[];
  recommended_resource_ids?: number[];
}

export class AssistantServiceError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export async function generateAssistantReply(
  db: DbState,
  user: DbUser,
  space: string,
  question: string
): Promise<AssistantReplyResult> {
  const targetPromo = space && space !== ADM ? space : user.role !== 'admin' && user.role !== 'staff' ? user.level : '';

  if (!targetPromo) {
    return {
      answer:
        "Je ne peux pas répondre sans promotion active sélectionnée. Sélectionne une promotion pour que je puisse classer ta question par matière et m’appuyer sur ses questions résolues et ses ressources.",
      meta: {
        classified_subject: null,
        solved_questions: [],
        resources: [],
        sources: [],
        is_unknown: true,
        is_exercise_guidance: false,
        mode: 'direct',
      },
    };
  }

  const promoSubjects = db.subjects
    .filter((s) => s.level === targetPromo)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
  const subjectById = new Map(promoSubjects.map((s) => [s.id, s]));

  const qw = tokenize(question);

  // 1. Score promotion subjects directly
  const subjectScores = new Map<number, number>();
  for (const s of promoSubjects) {
    const sc = scoreTokens(qw, [
      [s.name, 5],
      [s.description || '', 2],
      [s.semester || '', 1],
    ]);
    if (sc > 0) subjectScores.set(s.id, sc);
  }

  // 2. Gather solved questions strictly from the active promotion
  const solvedCandidates = db.posts
    .filter((p) => p.level === targetPromo && p.type === 'question' && (p.solved === 1 || p.accepted_reply_id !== null))
    .map((p) => {
      const accepted = p.accepted_reply_id
        ? db.replies.find((r) => r.id === p.accepted_reply_id)
        : [...db.replies].filter((r) => r.post_id === p.id).sort((a, b) => b.id - a.id)[0];
      const subj = p.subject_id ? subjectById.get(p.subject_id) : undefined;
      const sc = scoreTokens(qw, [
        [p.title, 4],
        [p.body, 2],
        [accepted?.body || '', 2],
        [subj?.name || '', 2],
      ]);
      return { post: p, accepted, subj, score: sc };
    })
    .sort((a, b) => b.score - a.score || b.post.created_at - a.post.created_at);

  // 3. Gather resources strictly from the active promotion
  const resourceCandidates = db.posts
    .filter((p) => p.level === targetPromo && p.type === 'resource')
    .map((p) => {
      const subj = p.subject_id ? subjectById.get(p.subject_id) : undefined;
      const files = db.files
        .filter((f) => f.owner_type === 'resource' && Number(f.owner_id) === p.id)
        .map((f) => f.name);
      const sc = scoreTokens(qw, [
        [p.title, 4],
        [p.body, 2],
        [files.join(' '), 3],
        [p.url || '', 1],
        [subj?.name || '', 2],
      ]);
      return { post: p, subj, files, score: sc };
    })
    .sort((a, b) => b.score - a.score || b.post.created_at - a.post.created_at);

  // Boost subject score slightly from strong solved/resource hits
  for (const hit of solvedCandidates.slice(0, 4)) {
    if (hit.score >= 3 && hit.subj) {
      subjectScores.set(hit.subj.id, (subjectScores.get(hit.subj.id) || 0) + 1);
    }
  }
  for (const hit of resourceCandidates.slice(0, 4)) {
    if (hit.score >= 3 && hit.subj) {
      subjectScores.set(hit.subj.id, (subjectScores.get(hit.subj.id) || 0) + 1);
    }
  }

  const topSolvedForPrompt = [
    ...solvedCandidates.filter((x) => x.score >= 2).slice(0, 6),
    ...solvedCandidates.filter((x) => x.score < 2).slice(0, 6),
  ].slice(0, 10);

  const topResourcesForPrompt = [
    ...resourceCandidates.filter((x) => x.score >= 2).slice(0, 6),
    ...resourceCandidates.filter((x) => x.score < 2).slice(0, 6),
  ].slice(0, 10);

  const fallbackSubjectEntry = [...subjectScores.entries()].sort((a, b) => b[1] - a[1])[0];
  const fallbackSubject =
    fallbackSubjectEntry && fallbackSubjectEntry[1] >= 2 ? subjectById.get(fallbackSubjectEntry[0]) || null : null;

  const strongSolvedHits = solvedCandidates.filter((x) => x.score >= 2).slice(0, 3);
  const strongResourceHits = resourceCandidates.filter((x) => x.score >= 2).slice(0, 3);

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY' && db.settings.ai_on !== '0') {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const subjectsContext =
      promoSubjects.length > 0
        ? promoSubjects
            .map(
              (s) =>
                `- ID ${s.id} : ${s.name}${s.semester ? ` (${s.semester})` : ''}${s.description ? ` — ${s.description}` : ''}`
            )
            .join('\n')
        : '(aucune matière définie pour cette promotion)';

    const solvedContext =
      topSolvedForPrompt.length > 0
        ? topSolvedForPrompt
            .map((h) => {
              const replyTxt = h.accepted?.body ? truncateExcerpt(h.accepted.body, 320) : '(aucun texte de réponse)';
              return `- [Q#${h.post.id}] Titre : « ${h.post.title} » | Matière : ${h.subj?.name || 'Non classée'} | Détail : ${truncateExcerpt(h.post.body, 180)} | Réponse acceptée : ${replyTxt}`;
            })
            .join('\n')
        : '(aucune question résolue enregistrée dans cette promotion)';

    const resourcesContext =
      topResourcesForPrompt.length > 0
        ? topResourcesForPrompt
            .map((r) => {
              const filesTxt = r.files.length > 0 ? ` | Fichiers : ${r.files.join(', ')}` : '';
              const urlTxt = r.post.url ? ` | Lien : ${r.post.url}` : '';
              return `- [R#${r.post.id}] Titre : « ${r.post.title} » | Matière : ${r.subj?.name || 'Non classée'} | Description : ${truncateExcerpt(r.post.body, 220)}${filesTxt}${urlTxt}`;
            })
            .join('\n')
        : '(aucune ressource partagée dans cette promotion)';

    const systemInstruction = `Tu es l'Assistant IA pédagogique d'ESTM Entraide.
Toute ancienne fonction générale (FAQ administrative, guide de plateforme, agenda, annonces, vie du campus, orientation générale) a été révoquée. Tu ne réponds JAMAIS sur ces sujets avec des connaissances générales.

Ta UNIQUE et EXACTE fonction comporte ces 5 règles impératives :
1. CLASSER la question par matière : choisis le subject_id EXACT parmi la liste des matières de la promotion active. Si aucune matière ne correspond, mets subject_id = 0.
2. PROPOSER les questions déjà résolues (recommended_question_ids) et les ressources de la promotion (recommended_resource_ids) qui sont réellement pertinentes pour la question (uniquement des IDs présents dans les listes fournies, sinon []).
3. DONNER UNE PISTE appuyée EXCLUSIVEMENT sur ces questions résolues et ressources de la promotion, EN CITANT EXPLICITEMENT ta source dans la réponse (ex. « D'après la ressource "…" » ou « Voir la question résolue "…" ») et en listant les clés exactes utilisées dans cited_sources (uniquement au format "Q#ID" ou "R#ID").
4. DIRE CLAIREMENT QUAND TU NE SAIS PAS : si aucune question résolue ni ressource fournie dans la promotion ne permet d'appuyer une piste fiable (ou si la question est hors de ces sources, par exemple administrative ou sans support dans la promotion), mets is_unknown = true, laisse cited_sources = [], et dis honnêtement que tu ne sais pas répondre à partir des questions résolues et ressources de la promotion, en invitant l'étudiant à poser sa question dans Entraide. N'invente JAMAIS de source, de cours ni de réponse non appuyée sur les données fournies.
5. GUIDER L'ÉTUDIANT SANS DONNER LA SOLUTION COMPLÈTE D'UN EXERCICE : dès que la question porte sur un exercice, un TP, un problème, un calcul, une requête SQL, un algorithme ou du code, mets is_exercise_guidance = true. Ne donne JAMAIS la solution complète, ni le corrigé entier, ni le code final prêt à copier. Donne seulement une piste de méthode, la notion à vérifier dans la source citée, et une première étape ou question de guidage.

Réponds en français, de manière claire, concise et bienveillante (tutoie l'étudiant). Ne cite aucune clé technique brute comme "[Q#3]" dans answer : cite le titre naturel entre guillemets.`;

    const prompt = `Promotion active : ${targetPromo}

Matières disponibles de la promotion :
${subjectsContext}

Questions déjà résolues de la promotion :
${solvedContext}

Ressources de la promotion :
${resourcesContext}

Question de l'étudiant :
${question}`;

    const schema = {
      type: 'object',
      properties: {
        subject_id: {
          type: 'integer',
          description: 'ID exact de la matière de la promotion active, ou 0 si aucune matière ne correspond.',
        },
        is_unknown: {
          type: 'boolean',
          description: 'true si aucune question résolue ni ressource fournie ne permet d’appuyer une piste fiable.',
        },
        is_exercise_guidance: {
          type: 'boolean',
          description: 'true si la réponse guide l’étudiant sur un exercice/TP/problème sans donner la solution complète.',
        },
        answer: {
          type: 'string',
          description: 'Piste appuyée exclusivement sur les sources de la promotion en citant les titres exacts, ou aveu honnête que tu ne sais pas.',
        },
        cited_sources: {
          type: 'array',
          items: { type: 'string' },
          description: 'Clés exactes des sources utilisées, uniquement au format "Q#ID" ou "R#ID".',
        },
        recommended_question_ids: {
          type: 'array',
          items: { type: 'integer' },
          description: 'IDs exacts des questions résolues pertinentes de la promotion.',
        },
        recommended_resource_ids: {
          type: 'array',
          items: { type: 'integer' },
          description: 'IDs exacts des ressources pertinentes de la promotion.',
        },
      },
      required: [
        'subject_id',
        'is_unknown',
        'is_exercise_guidance',
        'answer',
        'cited_sources',
        'recommended_question_ids',
        'recommended_resource_ids',
      ],
    };

    const allowedSolvedMap = new Map(topSolvedForPrompt.map((x) => [x.post.id, x]));
    const allowedResourceMap = new Map(topResourcesForPrompt.map((x) => [x.post.id, x]));

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: systemInstruction,
          input: prompt,
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        });

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          throw new Error('Réponse vide du service IA.');
        }
        const parsed = JSON.parse(rawJson) as GeminiAssistantJson;
        const answerText = String(parsed.answer || '').trim();
        if (!answerText) {
          throw new Error('Texte de réponse IA vide.');
        }

        const matchedSubj =
          parsed.subject_id && parsed.subject_id > 0 ? subjectById.get(parsed.subject_id) || null : null;

        const recQuestions = Array.from(new Set(parsed.recommended_question_ids || []))
          .map((id) => allowedSolvedMap.get(Number(id)))
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
          .slice(0, 4)
          .map((x) => ({
            id: x.post.id,
            title: x.post.title,
            subject_name: x.subj?.name,
            excerpt: truncateExcerpt(x.accepted?.body || x.post.body, 140),
            url: `/?page=help&post=${x.post.id}`,
          }));

        const recResources = Array.from(new Set(parsed.recommended_resource_ids || []))
          .map((id) => allowedResourceMap.get(Number(id)))
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
          .slice(0, 4)
          .map((r) => ({
            id: r.post.id,
            title: r.post.title,
            subject_name: r.subj?.name,
            excerpt: truncateExcerpt(r.post.body, 140),
            file_names: r.files,
            has_url: Boolean(r.post.url && /^https?:\/\//i.test(r.post.url)),
            url: '/?page=resources',
          }));

        const sources: NonNullable<AiChatMeta['sources']> = [];
        const seenLabels = new Set<string>();
        const pushSource = (label: string, kind: 'question' | 'resource', ref_url?: string) => {
          if (!label || seenLabels.has(label)) return;
          seenLabels.add(label);
          sources.push({ label, kind, ref_url });
        };

        for (const rawKey of parsed.cited_sources || []) {
          const key = String(rawKey || '').trim();
          const qm = /^Q#(\d+)$/i.exec(key);
          if (qm) {
            const qHit = allowedSolvedMap.get(Number(qm[1]));
            if (qHit) {
              pushSource(`Question résolue : « ${qHit.post.title} »`, 'question', `/?page=help&post=${qHit.post.id}`);
              continue;
            }
          }
          const rm = /^R#(\d+)$/i.exec(key);
          if (rm) {
            const rHit = allowedResourceMap.get(Number(rm[1]));
            if (rHit) {
              pushSource(`Ressource : « ${rHit.post.title} »`, 'resource', '/?page=resources');
              continue;
            }
          }
        }

        const isUnknown = Boolean(parsed.is_unknown) || (sources.length === 0 && recQuestions.length === 0 && recResources.length === 0);

        return {
          answer: answerText,
          meta: {
            classified_subject: matchedSubj
              ? { id: matchedSubj.id, name: matchedSubj.name, semester: matchedSubj.semester, hue: matchedSubj.hue }
              : null,
            solved_questions: isUnknown ? [] : recQuestions,
            resources: isUnknown ? [] : recResources,
            sources: isUnknown ? [] : sources,
            is_unknown: isUnknown,
            is_exercise_guidance: !isUnknown && Boolean(parsed.is_exercise_guidance),
            mode: 'ai',
          },
        };
      } catch (err) {
        lastErr = err;
        const status = (err as { status?: number })?.status;
        if (attempt === 0 && (status === 500 || status === 502 || status === 503)) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        break;
      }
    }

    const status = (lastErr as { status?: number })?.status;
    const msg = String((lastErr as Error)?.message || '');
    console.error('[Assistant IA] Gemini error:', status, msg);
    if (status === 403 || status === 400 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
      throw new AssistantServiceError(
        "L'assistant IA ne parvient pas à s'authentifier auprès du service Gemini. Vérifie la clé API dans Settings > Secrets.",
        502
      );
    }
    if (status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
      throw new AssistantServiceError(
        "Quota du service Gemini temporairement atteint. Réessaie dans quelques instants.",
        429
      );
    }
    throw new AssistantServiceError(
      "Le service de l'Assistant IA est momentanément indisponible. Réessaie dans un instant.",
      502
    );
  }

  // Direct promotion lookup mode (when GEMINI_API_KEY is not configured)
  const solvedItems = strongSolvedHits.map((x) => ({
    id: x.post.id,
    title: x.post.title,
    subject_name: x.subj?.name,
    excerpt: truncateExcerpt(x.accepted?.body || x.post.body, 140),
    url: `/?page=help&post=${x.post.id}`,
  }));
  const resourceItems = strongResourceHits.map((r) => ({
    id: r.post.id,
    title: r.post.title,
    subject_name: r.subj?.name,
    excerpt: truncateExcerpt(r.post.body, 140),
    file_names: r.files,
    has_url: Boolean(r.post.url && /^https?:\/\//i.test(r.post.url)),
    url: '/?page=resources',
  }));

  const sources: NonNullable<AiChatMeta['sources']> = [
    ...solvedItems.map((q) => ({
      label: `Question résolue : « ${q.title} »`,
      kind: 'question' as const,
      ref_url: q.url,
    })),
    ...resourceItems.map((r) => ({
      label: `Ressource : « ${r.title} »`,
      kind: 'resource' as const,
      ref_url: r.url,
    })),
  ];

  const hasAny = solvedItems.length > 0 || resourceItems.length > 0;
  if (!hasAny) {
    return {
      answer:
        "Je ne sais pas répondre à cette question à partir des questions déjà résolues et des ressources de ta promotion. Pose-la dans **Entraide** en précisant la matière pour obtenir l’aide de ta promotion.",
      meta: {
        classified_subject: fallbackSubject
          ? { id: fallbackSubject.id, name: fallbackSubject.name, semester: fallbackSubject.semester, hue: fallbackSubject.hue }
          : null,
        solved_questions: [],
        resources: [],
        sources: [],
        is_unknown: true,
        is_exercise_guidance: false,
        mode: 'direct',
      },
    };
  }

  const lines: string[] = [];
  if (fallbackSubject) {
    lines.push(`**Matière identifiée** : ${fallbackSubject.name}${fallbackSubject.semester ? ` (${fallbackSubject.semester})` : ''}.`);
  }
  if (resourceItems.length > 0) {
    lines.push(
      `Consulte en priorité la ressource **« ${resourceItems[0].title} »**${resourceItems[0].excerpt ? ` — ${resourceItems[0].excerpt}` : ''} *(Source : Ressource de la promotion)*.`
    );
  }
  if (solvedItems.length > 0) {
    lines.push(
      `Une question proche a déjà été résolue : **« ${solvedItems[0].title} »** — ouvre-la ci-dessous pour suivre la démarche sans copier une solution toute faite *(Source : Entraide, question résolue)*.`
    );
  }

  return {
    answer: lines.join('\n\n'),
    meta: {
      classified_subject: fallbackSubject
        ? { id: fallbackSubject.id, name: fallbackSubject.name, semester: fallbackSubject.semester, hue: fallbackSubject.hue }
        : null,
      solved_questions: solvedItems,
      resources: resourceItems,
      sources,
      is_unknown: false,
      is_exercise_guidance: true,
      mode: 'direct',
    },
  };
}
