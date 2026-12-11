import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  type DbState,
  type DbUser,
  type DeskType,
  normalizeRestoredDbState,
  type UserRole,
  type UserStatus,
} from './databaseModel.ts';

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'ascii');
export const MAX_SQLITE_BYTES = 18 * 1024 * 1024;

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      const initFn =
        typeof initSqlJs === 'function'
          ? initSqlJs
          : (initSqlJs as unknown as { default: typeof initSqlJs }).default;
      const wasmPath = path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm');
      let wasmBinary: ArrayBuffer | undefined;
      if (fs.existsSync(wasmPath)) {
        const raw = fs.readFileSync(wasmPath);
        wasmBinary = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
      }
      return initFn(wasmBinary ? { wasmBinary } : undefined);
    })();
  }
  return sqlJsPromise;
}

export function decodeBase64Upload(raw: string): Buffer | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/^data:[^,]*;base64,/i, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0 || buf.length > MAX_SQLITE_BYTES) return null;
  return buf;
}

export function isSqliteBuffer(buf: Buffer): boolean {
  if (buf.length < 100) return false;
  return buf.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC);
}

type SqlRow = Record<string, unknown>;

const ALLOWED_TABLES = new Set([
  'users',
  'filieres',
  'promotions',
  'classes',
  'subjects',
  'user_subjects',
  'posts',
  'replies',
  'likes',
  'workgroups',
  'group_members',
  'group_invites',
  'tasks',
  'messages',
  'shop_items',
  'shop_likes',
  'journal_posts',
  'figures',
  'vote_elections',
  'vote_candidates',
  'vote_voters',
  'vote_ballots',
  'guichet_threads',
  'guichet_msgs',
  'guichet_hidden',
  'guichet_faq',
  'faq_history',
  'sugg_msgs',
  'sugg_clear',
  'sugg_arch',
  'events',
  'team_tasks',
  'notifications',
  'notif_once',
  'survey_resp',
  'password_resets',
  'security_log',
  'audit_log',
  'ai_chat',
  'ai_usage',
  'year_archives',
  'year_students',
  'settings',
]);

function tableExists(db: Database, table: string): boolean {
  if (!ALLOWED_TABLES.has(table)) return false;
  const stmt = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");
  try {
    stmt.bind([table]);
    return stmt.step();
  } finally {
    stmt.free();
  }
}

function queryRows(db: Database, sql: string): SqlRow[] {
  const stmt = db.prepare(sql);
  try {
    const rows: SqlRow[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as SqlRow);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function safeRows(db: Database, table: string, orderBy = 'id'): SqlRow[] {
  if (!tableExists(db, table)) return [];
  try {
    return queryRows(db, `SELECT * FROM "${table}" ORDER BY ${orderBy}`);
  } catch {
    return queryRows(db, `SELECT * FROM "${table}"`);
  }
}

function strVal(v: unknown, fallback = ''): string {
  if (v === null || v === undefined) return fallback;
  return String(v);
}

function intVal(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function asRole(v: unknown): UserRole {
  const r = strVal(v, 'student');
  if (r === 'admin' || r === 'manager' || r === 'staff' || r === 'student') return r;
  return 'student';
}

function asStatus(v: unknown, active: unknown): UserStatus {
  const s = strVal(v) || (active !== undefined && active !== null && intVal(active, 1) === 0 ? 'suspended' : 'active');
  if (s === 'active' || s === 'suspended' || s === 'banned' || s === 'graduated') return s;
  return 'active';
}

function asDesk(v: unknown): DeskType | '' {
  const d = strVal(v);
  if (d === 'accueil' || d === 'communication') return d;
  return '';
}

export async function parseSqliteBackupToDbState(buf: Buffer): Promise<DbState> {
  if (!isSqliteBuffer(buf)) {
    throw new Error('Le fichier sélectionné n’est pas une base SQLite valide.');
  }
  const SQL = await getSqlJs();
  let sqlite: Database | null = null;
  try {
    sqlite = new SQL.Database(new Uint8Array(buf));
    if (!tableExists(sqlite, 'users')) {
      throw new Error('Cette base SQLite ne contient aucune table des utilisateurs.');
    }

    const users: DbUser[] = safeRows(sqlite, 'users', 'id').map((u) => ({
      id: intVal(u.id),
      email: strVal(u.email).trim().toLowerCase(),
      name: strVal(u.name).trim(),
      password_hash: strVal(u.password_hash),
      role: asRole(u.role),
      bio: strVal(u.bio),
      klass: strVal(u.klass),
      level: strVal(u.level, 'L3') || 'L3',
      filiere: strVal(u.filiere),
      status: asStatus(u.status, u.active),
      status_reason: strVal(u.status_reason),
      status_until: intVal(u.status_until),
      must_change_password: intVal(u.must_change_password),
      journal_poster: intVal(u.journal_poster),
      staff_role: asDesk(u.staff_role),
      staff_ok: u.staff_ok !== null && u.staff_ok !== undefined ? intVal(u.staff_ok, 1) : 1,
      created_at: intVal(u.created_at),
      last_login: u.last_login !== null && u.last_login !== undefined ? intVal(u.last_login) : null,
    }));

    const filieres = safeRows(sqlite, 'filieres', 'sort, code').map((r) => ({
      code: strVal(r.code),
      name: strVal(r.name),
      sort: intVal(r.sort),
    }));

    const promotions = safeRows(sqlite, 'promotions', 'sort, code').map((r) => ({
      code: strVal(r.code),
      level: strVal(r.level),
      filiere: strVal(r.filiere),
      name: strVal(r.name),
      logo: strVal(r.logo),
      sort: intVal(r.sort),
    }));

    const classes = safeRows(sqlite, 'classes', 'sort, id').map((r) => ({
      id: intVal(r.id),
      promo: strVal(r.promo),
      name: strVal(r.name),
      sort: intVal(r.sort),
    }));

    const subjects = safeRows(sqlite, 'subjects', 'sort, id').map((r) => ({
      id: intVal(r.id),
      name: strVal(r.name),
      description: strVal(r.description),
      hue: intVal(r.hue),
      sort: intVal(r.sort),
      level: strVal(r.level, 'L3') || 'L3',
      semester: strVal(r.semester).trim().slice(0, 24),
    }));

    const user_subjects = safeRows(sqlite, 'user_subjects', 'user_id, subject_id').map((r) => ({
      user_id: intVal(r.user_id),
      subject_id: intVal(r.subject_id),
      kind: (strVal(r.kind) === 'help' ? 'help' : 'need') as 'need' | 'help',
    }));

    const posts = safeRows(sqlite, 'posts', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      type: (['question', 'discussion', 'resource'].includes(strVal(r.type))
        ? strVal(r.type)
        : 'question') as 'question' | 'discussion' | 'resource',
      subject_id: r.subject_id !== null && r.subject_id !== undefined ? intVal(r.subject_id) : null,
      title: strVal(r.title),
      body: strVal(r.body),
      url: strVal(r.url),
      solved: intVal(r.solved),
      accepted_reply_id: r.accepted_reply_id !== null && r.accepted_reply_id !== undefined ? intVal(r.accepted_reply_id) : null,
      pinned: intVal(r.pinned),
      level: strVal(r.level, 'L3') || 'L3',
      created_at: intVal(r.created_at),
    }));

    const replies = safeRows(sqlite, 'replies', 'id').map((r) => ({
      id: intVal(r.id),
      post_id: intVal(r.post_id),
      user_id: intVal(r.user_id),
      body: strVal(r.body),
      created_at: intVal(r.created_at),
    }));

    const likes = safeRows(sqlite, 'likes', 'user_id').map((r) => ({
      user_id: intVal(r.user_id),
      target_type: strVal(r.target_type),
      target_id: intVal(r.target_id),
    }));

    const workgroups = safeRows(sqlite, 'workgroups', 'id').map((r) => ({
      id: intVal(r.id),
      name: strVal(r.name),
      subject_id: r.subject_id !== null && r.subject_id !== undefined ? intVal(r.subject_id) : null,
      goal: strVal(r.goal),
      deadline: strVal(r.deadline),
      owner_id: intVal(r.owner_id),
      level: strVal(r.level, 'L3') || 'L3',
      visibility: (strVal(r.visibility) === 'open' ? 'open' : 'private') as 'open' | 'private',
      created_at: intVal(r.created_at),
    }));

    const group_members = safeRows(sqlite, 'group_members', 'group_id, user_id').map((r) => ({
      group_id: intVal(r.group_id),
      user_id: intVal(r.user_id),
      joined_at: intVal(r.joined_at),
    }));

    const group_invites = safeRows(sqlite, 'group_invites', 'group_id, user_id').map((r) => ({
      group_id: intVal(r.group_id),
      user_id: intVal(r.user_id),
      invited_by: intVal(r.invited_by),
      created_at: intVal(r.created_at),
    }));

    const tasks = safeRows(sqlite, 'tasks', 'id').map((r) => ({
      id: intVal(r.id),
      group_id: intVal(r.group_id),
      text: strVal(r.text),
      done: intVal(r.done),
      created_at: intVal(r.created_at),
    }));

    const messages = safeRows(sqlite, 'messages', 'id').map((r) => ({
      id: intVal(r.id),
      scope: strVal(r.scope),
      user_id: intVal(r.user_id),
      body: strVal(r.body),
      created_at: intVal(r.created_at),
    }));

    const shop_items = safeRows(sqlite, 'shop_items', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      title: strVal(r.title),
      body: strVal(r.body),
      price: strVal(r.price),
      whatsapp: strVal(r.whatsapp),
      created_at: intVal(r.created_at),
      expires_at: intVal(r.expires_at),
    }));

    const shop_likes = safeRows(sqlite, 'shop_likes', 'item_id, user_id').map((r) => ({
      item_id: intVal(r.item_id),
      user_id: intVal(r.user_id),
    }));

    const journal_posts = safeRows(sqlite, 'journal_posts', 'id').map((r) => ({
      id: intVal(r.id),
      title: strVal(r.title),
      category: (['annonce', 'actualite', 'associative', 'estudiantine'].includes(strVal(r.category))
        ? strVal(r.category)
        : 'actualite') as 'annonce' | 'actualite' | 'associative' | 'estudiantine',
      body: strVal(r.body),
      created_at: intVal(r.created_at),
      author_id: intVal(r.author_id),
    }));

    const figures = safeRows(sqlite, 'figures', 'id').map((r) => ({
      id: intVal(r.id),
      name: strVal(r.name),
      role: strVal(r.role),
      category: (['prof', 'admin', 'alumni'].includes(strVal(r.category)) ? strVal(r.category) : 'prof') as
        | 'prof'
        | 'admin'
        | 'alumni',
      quote: strVal(r.quote),
      created_at: intVal(r.created_at),
      author_id: intVal(r.author_id),
    }));

    const vote_elections = safeRows(sqlite, 'vote_elections', 'id').map((r) => ({
      id: intVal(r.id),
      title: strVal(r.title),
      status: (['draft', 'open', 'closed'].includes(strVal(r.status)) ? strVal(r.status) : 'draft') as
        | 'draft'
        | 'open'
        | 'closed',
      proclaimed: intVal(r.proclaimed),
      created_at: intVal(r.created_at),
    }));

    const vote_candidates = safeRows(sqlite, 'vote_candidates', 'id').map((r) => ({
      id: intVal(r.id),
      election_id: intVal(r.election_id),
      name: strVal(r.name),
      klass: strVal(r.klass),
      slogan: strVal(r.slogan),
      program: strVal(r.program),
      created_at: intVal(r.created_at),
    }));

    const vote_voters = safeRows(sqlite, 'vote_voters', 'election_id, user_id').map((r) => ({
      election_id: intVal(r.election_id),
      user_id: intVal(r.user_id),
      voted_at: intVal(r.voted_at),
    }));

    const vote_ballots = safeRows(sqlite, 'vote_ballots', 'token').map((r) => ({
      token: strVal(r.token),
      election_id: intVal(r.election_id),
      candidate_id: intVal(r.candidate_id),
    }));

    const guichet_threads = safeRows(sqlite, 'guichet_threads', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      desk: (strVal(r.desk) === 'communication' ? 'communication' : 'accueil') as DeskType,
      subject: strVal(r.subject),
      status: (['open', 'progress', 'done'].includes(strVal(r.status)) ? strVal(r.status) : 'open') as
        | 'open'
        | 'progress'
        | 'done',
      last_from: (strVal(r.last_from) === 'staff' ? 'staff' : 'student') as 'student' | 'staff',
      created_at: intVal(r.created_at),
      updated_at: intVal(r.updated_at),
    }));

    const guichet_msgs = safeRows(sqlite, 'guichet_msgs', 'id').map((r) => ({
      id: intVal(r.id),
      thread_id: intVal(r.thread_id),
      user_id: intVal(r.user_id),
      from_staff: intVal(r.from_staff),
      body: strVal(r.body),
      created_at: intVal(r.created_at),
      edited_at: intVal(r.edited_at),
      cancelled_at: intVal(r.cancelled_at),
    }));

    const guichet_hidden = safeRows(sqlite, 'guichet_hidden', 'thread_id, user_id').map((r) => ({
      thread_id: intVal(r.thread_id),
      user_id: intVal(r.user_id),
    }));

    const guichet_faq = safeRows(sqlite, 'guichet_faq', 'id').map((r) => ({
      id: intVal(r.id),
      desk: (strVal(r.desk) === 'communication' ? 'communication' : 'accueil') as DeskType,
      question: strVal(r.question),
      answer: strVal(r.answer),
      author_id: intVal(r.author_id),
      created_at: intVal(r.created_at),
      edited_at: intVal(r.edited_at),
      deleted_at: intVal(r.deleted_at),
      deleted_by: intVal(r.deleted_by),
    }));

    const faq_history = safeRows(sqlite, 'faq_history', 'id').map((r) => ({
      id: intVal(r.id),
      faq_id: intVal(r.faq_id),
      question: strVal(r.question),
      answer: strVal(r.answer),
      by_id: intVal(r.by_id),
      at: intVal(r.at),
    }));

    const sugg_msgs = safeRows(sqlite, 'sugg_msgs', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      from_admin: intVal(r.from_admin),
      body: strVal(r.body),
      created_at: intVal(r.created_at),
      seen: intVal(r.seen),
      cancelled_at: intVal(r.cancelled_at),
    }));

    const sugg_clear = safeRows(sqlite, 'sugg_clear', 'owner_id, viewer_id').map((r) => ({
      owner_id: intVal(r.owner_id),
      viewer_id: intVal(r.viewer_id),
      upto_id: intVal(r.upto_id),
    }));

    const sugg_arch = safeRows(sqlite, 'sugg_arch', 'owner_id').map((r) => ({
      owner_id: intVal(r.owner_id),
      at: intVal(r.at),
    }));

    const events = safeRows(sqlite, 'events', 'id').map((r) => ({
      id: intVal(r.id),
      title: strVal(r.title),
      place: strVal(r.place),
      note: strVal(r.note),
      starts_at: intVal(r.starts_at),
      author_id: intVal(r.author_id),
      reminded: intVal(r.reminded),
      created_at: intVal(r.created_at),
    }));

    const team_tasks = safeRows(sqlite, 'team_tasks', 'id').map((r) => ({
      id: intVal(r.id),
      title: strVal(r.title),
      note: strVal(r.note),
      assignee_id: intVal(r.assignee_id),
      due: strVal(r.due),
      status: (['todo', 'doing', 'done'].includes(strVal(r.status)) ? strVal(r.status) : 'todo') as
        | 'todo'
        | 'doing'
        | 'done',
      author_id: intVal(r.author_id),
      created_at: intVal(r.created_at),
      done_at: intVal(r.done_at),
    }));

    const notifications = safeRows(sqlite, 'notifications', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      kind: strVal(r.kind),
      title: strVal(r.title),
      body: strVal(r.body),
      url: strVal(r.url),
      created_at: intVal(r.created_at),
      read_at: intVal(r.read_at),
      n: intVal(r.n, 1),
    }));

    const notif_once = safeRows(sqlite, 'notif_once', 'k').map((r) => ({
      k: strVal(r.k),
      created_at: intVal(r.created_at),
    }));

    const survey_resp = safeRows(sqlite, 'survey_resp', 'user_id').map((r) => {
      let ans: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(strVal(r.answers, '{}')) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          ans = parsed as Record<string, unknown>;
        }
      } catch {
        ans = {};
      }
      return {
        user_id: intVal(r.user_id),
        promo: strVal(r.promo),
        answers: ans,
        created_at: intVal(r.created_at),
        updated_at: intVal(r.updated_at),
      };
    });

    const password_resets = safeRows(sqlite, 'password_resets', 'user_id').map((r) => ({
      user_id: intVal(r.user_id),
      code_hash: strVal(r.code_hash),
      code_plain: strVal(r.code_plain),
      attempts: intVal(r.attempts),
      created_at: intVal(r.created_at),
      expires_at: intVal(r.expires_at),
    }));

    const security_log = safeRows(sqlite, 'security_log', 'id').map((r) => ({
      id: intVal(r.id),
      ts: intVal(r.ts),
      ip: strVal(r.ip),
      kind: strVal(r.kind),
      detail: strVal(r.detail),
      user_id: intVal(r.user_id),
    }));

    const audit_log = safeRows(sqlite, 'audit_log', 'id').map((r) => ({
      id: intVal(r.id),
      actor_id: intVal(r.actor_id),
      actor_name: strVal(r.actor_name),
      promo: strVal(r.promo),
      action: strVal(r.action),
      detail: strVal(r.detail),
      created_at: intVal(r.created_at),
    }));

    const ai_chat = safeRows(sqlite, 'ai_chat', 'id').map((r) => ({
      id: intVal(r.id),
      user_id: intVal(r.user_id),
      role: (strVal(r.role) === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      body: strVal(r.body),
      created_at: intVal(r.created_at),
    }));

    const ai_usage = safeRows(sqlite, 'ai_usage', 'user_id, day').map((r) => ({
      user_id: intVal(r.user_id),
      day: strVal(r.day),
      n: intVal(r.n),
    }));

    const year_archives = safeRows(sqlite, 'year_archives', 'id').map((r) => ({
      id: intVal(r.id),
      year: strVal(r.year),
      next_year: strVal(r.next_year),
      closed_at: intVal(r.closed_at),
      admin_id: intVal(r.admin_id),
      n_pass: intVal(r.n_pass),
      n_rep: intVal(r.n_rep),
      n_grad: intVal(r.n_grad),
    }));

    const year_students = safeRows(sqlite, 'year_students', 'id').map((r) => ({
      id: intVal(r.id),
      archive_id: intVal(r.archive_id),
      user_id: intVal(r.user_id),
      name: strVal(r.name),
      email: strVal(r.email),
      from_promo: strVal(r.from_promo),
      from_name: strVal(r.from_name),
      from_class: strVal(r.from_class),
      outcome: (['pass', 'rep', 'grad'].includes(strVal(r.outcome)) ? strVal(r.outcome) : 'rep') as
        | 'pass'
        | 'rep'
        | 'grad',
      to_promo: strVal(r.to_promo),
      to_name: strVal(r.to_name),
      from_role: asRole(r.from_role),
      from_status: asStatus(r.from_status, 1),
    }));

    const settings: Record<string, string> = {};
    for (const r of safeRows(sqlite, 'settings', 'key')) {
      const k = strVal(r.key);
      if (k && k !== 'session_secret') {
        settings[k] = strVal(r.value);
      }
    }

    const candidate: Partial<DbState> = {
      users,
      ...(filieres.length > 0 ? { filieres } : {}),
      ...(promotions.length > 0 ? { promotions } : {}),
      ...(classes.length > 0 ? { classes } : {}),
      ...(subjects.length > 0 ? { subjects } : {}),
      user_subjects,
      posts,
      replies,
      likes,
      workgroups,
      group_members,
      group_invites,
      tasks,
      messages,
      shop_items,
      shop_likes,
      ...(journal_posts.length > 0 ? { journal_posts } : {}),
      figures,
      vote_elections,
      vote_candidates,
      vote_voters,
      vote_ballots,
      guichet_threads,
      guichet_msgs,
      guichet_hidden,
      ...(guichet_faq.length > 0 ? { guichet_faq } : {}),
      faq_history,
      sugg_msgs,
      sugg_clear,
      sugg_arch,
      ...(events.length > 0 ? { events } : {}),
      team_tasks,
      notifications,
      notif_once,
      survey_resp,
      password_resets,
      security_log,
      audit_log,
      ai_chat,
      ai_usage,
      year_archives,
      year_students,
      login_attempts: [],
      settings,
      files: [],
    };

    const normalized = normalizeRestoredDbState(candidate);
    if (!normalized.users.some((u) => u.role === 'admin' && u.status === 'active' && u.email && u.password_hash)) {
      throw new Error('La base SQLite ne contient aucun compte administrateur actif.');
    }
    return normalized;
  } finally {
    if (sqlite) {
      sqlite.close();
    }
  }
}

export function validateJsonBackupCandidate(raw: unknown): DbState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Fichier de sauvegarde JSON invalide.');
  }
  const candidate = raw as Partial<DbState>;
  if (!Array.isArray(candidate.users) || !Array.isArray(candidate.promotions) || !Array.isArray(candidate.subjects)) {
    throw new Error('Fichier de sauvegarde JSON invalide.');
  }
  const validUsers = candidate.users.every(
    (u) =>
      u &&
      typeof u === 'object' &&
      typeof u.email === 'string' &&
      u.email.trim().length > 0 &&
      typeof u.password_hash === 'string' &&
      u.password_hash.length > 0
  );
  if (!validUsers) {
    throw new Error('Certains comptes de la sauvegarde sont invalides.');
  }
  const hasAdmin = candidate.users.some((u) => u.role === 'admin' && (u.status === 'active' || !u.status));
  if (!hasAdmin) {
    throw new Error('La sauvegarde doit contenir au moins un compte administrateur actif.');
  }
  const safeSettings =
    candidate.settings && typeof candidate.settings === 'object' && !Array.isArray(candidate.settings)
      ? Object.fromEntries(
          Object.entries(candidate.settings).filter(([k, v]) => k !== 'session_secret' && typeof v === 'string')
        )
      : {};
  const normalized = normalizeRestoredDbState({
    ...candidate,
    settings: safeSettings,
  });
  normalized.email_verifications = [];
  normalized.login_attempts = [];
  return normalized;
}

export function decodeGzipBackupCandidate(rawBase64: string): DbState {
  const buf = decodeBase64Upload(rawBase64);
  if (!buf) {
    throw new Error('Sauvegarde compressée invalide ou trop volumineuse.');
  }
  const inflated = zlib.gunzipSync(buf, { maxOutputLength: 24 * 1024 * 1024 });
  const parsed = JSON.parse(inflated.toString('utf-8')) as unknown;
  return validateJsonBackupCandidate(parsed);
}
