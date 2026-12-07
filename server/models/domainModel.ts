import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  ADM,
  type DbState,
  type DbStoredFile,
  type DbUser,
  DESKS,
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

const AI_GUIDE: Array<[string, string]> = [
  [
    'À quoi sert la plateforme',
    "ESTM Entraide réunit les étudiants et les responsables de l'école au même endroit : entraide sur les cours (questions et réponses), salons de discussion par matière, groupes de travail, ressources partagées, Guichet pour joindre les responsables, journal et figures de l'école, boutique des étudiants entrepreneurs, agenda et vote numérique.",
  ],
  [
    'Entraide, salons, groupes, ressources',
    'Entraide : un étudiant pose une question sur une matière, les autres répondent et la meilleure réponse est acceptée. Salons : un salon de discussion par matière et un salon « Vie de classe » par promotion. Groupes de travail : groupes publics ou privés avec objectif, échéance et tâches. Ressources : cours, exercices et liens partagés par matière.',
  ],
  [
    'Guichet ESTM',
    "Pour écrire en privé au responsable Accueil et orientation (inscription, filières, documents, orientation) ou au responsable Communication (actualités, événements, idées, signalements). Tu peux modifier ou annuler ton message ou supprimer la discussion de ta liste.",
  ],
  [
    'Suggestions',
    "Pour écrire directement à l'administrateur : une idée, un problème, une remarque. Menu Suggestions.",
  ],
  [
    'Mot de passe oublié',
    "Sur la page de connexion, « Mot de passe oublié » : tu demandes un code, l'administrateur te le transmet, puis tu choisis un nouveau mot de passe.",
  ],
  [
    'Vote Numérique',
    "Le menu Vote Numérique affiche le scrutin en cours. Chaque inscrit vote une seule fois et le choix reste secret. Les résultats sont visibles après la proclamation.",
  ],
  ['Journal ESTM', "Le Journal ESTM publie les actualités de l'école avec photos et vidéos."],
  ['Figures ESTM', "Figures ESTM présente les professeurs, l'administration et les alumni."],
  ['Étudiants Entrepreneurs', "La boutique des étudiants entrepreneurs : produits et services proposés par les étudiants pendant 24h."],
  ['Agenda', "L'agenda de l'école affiche les prochains événements."],
  [
    'Changement de promotion',
    "En fin d'année académique, l'administrateur archive les promotions et fait passer chaque étudiant au niveau supérieur avec les mêmes identifiants.",
  ],
  [
    "Installer l'application",
    "Sur téléphone ou ordinateur, utilise le bouton « Installer l'application » (ou dans Safari iPhone : Partager > Sur l'écran d'accueil).",
  ],
];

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

export function buildKnowledge(db: DbState, user: DbUser, space: string): Array<[string, string, string]> {
  const k: Array<[string, string, string]> = [];
  for (const f of db.guichet_faq.filter((x) => x.deleted_at === 0).slice(-60)) {
    k.push([f.question, f.answer, `FAQ ${DESKS[f.desk] || 'Guichet'}`]);
  }
  for (const [t, b] of AI_GUIDE) {
    k.push([t, b, 'Guide de la plateforme']);
  }
  const now = nowSec();
  for (const ev of db.events.filter((e) => e.starts_at >= now - 3600).slice(0, 12)) {
    const dt = new Date(ev.starts_at * 1000).toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    k.push([ev.title, `Prévu le ${dt}${ev.place ? `, lieu : ${ev.place}` : ''}${ev.note ? `. ${ev.note}` : ''}.`, 'Agenda']);
  }
  if (user.role === 'admin' || user.role === 'staff') {
    const st = officeStats(db);
    k.push([
      'Activité du bureau en direct',
      `${st.pend_accueil} demande(s) en attente à l'Accueil, ${st.pend_communication} en Communication, temps de réponse moyen : ${st.avg}, ${st.new7} nouvel(s) inscrit(s) cette semaine, vote : ${st.vote}.`,
      'Chiffres en direct',
    ]);
  }
  const ann = (db.settings[`announcement_${space}`] || '').trim();
  if (ann) {
    k.push(["Annonce de l'administration", ann, 'Annonce']);
  }
  return k;
}

export async function generateAssistantReply(db: DbState, user: DbUser, space: string, question: string): Promise<string> {
  const knowledge = buildKnowledge(db, user, space);
  const qw = tokenize(question);
  const scored: Array<[number, [string, string, string]]> = [];
  for (const row of knowledge) {
    const t = normText(row[0]);
    const b = normText(row[1]);
    let sc = 0;
    for (const w of qw) {
      if (t.includes(w)) sc += 3;
      if (b.includes(w)) sc += 1;
    }
    if (sc >= 2) scored.push([sc, row]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const hits = scored.slice(0, 4).map((x) => x[1]);

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY' && db.settings.ai_on !== '0') {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const ctx = hits.map((h) => `- ${h[0]} : ${h[1]} [${h[2]}]`).join('\n');
      const guide = AI_GUIDE.map(([t, x]) => `- ${t} : ${x}`).join('\n');
      const prompt = `Tu es l'Assistant ESTM, l'assistant de la plateforme ESTM Entraide (école ESTM, Dakar).
Règles : réponds en français, simplement, en 5 phrases maximum. N'invente jamais une règle, une date ou un tarif : appuie-toi sur les informations ci-dessous. Si tu ne sais pas, oriente vers le Guichet ESTM (Accueil et orientation ou Communication).

Fonctions :
${guide}

Contexte pertinent :
${ctx || '(aucune correspondance directe)'}

Question de ${user.name} : ${question}`;

      const resp = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });
      if (resp.text && resp.text.trim()) {
        return resp.text.trim();
      }
    } catch {
      // Fallback gracefully to offline search
    }
  }

  if (hits.length === 0) {
    return "Je n'ai pas trouvé de réponse précise dans la FAQ ni dans l'agenda de l'école. Le mieux est d'écrire au Guichet ESTM : Accueil et orientation pour l'inscription et les documents, ou Communication pour les actualités et événements.";
  }
  const top = hits.slice(0, 2).map((h) => `**${h[0]}** : ${h[1]} *(Source : ${h[2]})*`).join('\n\n');
  return user.role === 'admin' || user.role === 'staff'
    ? top
    : `${top}\n\nSi cela ne répond pas à ta question, tu peux écrire directement au Guichet ESTM.`;
}
