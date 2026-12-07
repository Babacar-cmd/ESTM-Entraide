import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  ADM,
  canonicalEmail,
  type DbUser,
  DESKS,
  type DeskType,
  getClassQuotaStatus,
  getDb,
  getPromoQuotaStatus,
  hashPassword,
  isPersistentStorageConfigured,
  isValidRosterEmail,
  nextId,
  normalizeKairosId,
  passwordVersion,
  replaceDbCache,
  sanitizeSelfUser,
  saveDb,
  sessionSecret,
  signSessionToken,
  validatePassword,
  verifyPassword,
} from '../models/databaseModel.ts';
import {
  decodeBase64Upload,
  decodeGzipBackupCandidate,
  parseSqliteBackupToDbState,
  validateJsonBackupCandidate,
} from '../models/sqliteImportModel.ts';
import {
  liftExpiredSuspensions,
  notifyUser,
  nowSec,
  promoName,
  purgeExpiredShop,
  runNotificationSweeps,
  secLog,
} from '../models/domainModel.ts';
import { ensureVapidKeys } from '../models/webPushModel.ts';
import {
  checkRateLimit,
  clientIp,
  formatClassesForPromo,
  parseCookies,
  requireAuth,
  resolveSessionUser,
  resolveSpace,
  setAppCookie,
} from '../middleware/authMiddleware.ts';
import {
  EmailNotConfiguredError,
  isEmailConfigured,
  sendPasswordResetCodeEmail,
  sendRegistrationCodeEmail,
} from '../models/emailModel.ts';
import {
  buildMicrosoftAuthorizeUrl,
  consumeMicrosoftHandoffToken,
  createMicrosoftHandoffToken,
  createMicrosoftVerifiedEmailToken,
  exchangeMicrosoftCodeForProfile,
  isMicrosoftOAuthConfigured,
  verifyMicrosoftState,
  verifyMicrosoftVerifiedEmailToken,
} from '../models/microsoftOAuthModel.ts';
import { isStaffOk } from '../models/domainModel.ts';
import { canAccessScope } from './roomsAndGroupsController.ts';

const ALLOWED_EMAIL_MSG = 'Veuillez saisir une adresse e-mail valide (sans alias « + » sur Gmail).';
const BASIC_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_LOGIN_ERR = 'Identifiants invalides. Vérifie tes informations et réessaie.';
const GENERIC_REGISTER_REJECT_MSG =
  'Impossible de valider ton inscription avec ces informations. Vérifie ton adresse e-mail, ton identifiant Kairos et ta classe ou contacte l’administration.';

export async function health(_req: Request, res: Response): Promise<void> {
  res.json({ ok: true, ts: nowSec() });
}

export async function serveFile(req: Request, res: Response): Promise<void> {
  const db = await getDb();
  const f = db.files.find((x) => x.id === req.params.id);
  if (!f) {
    res.status(404).send('Fichier introuvable');
    return;
  }
  if (f.owner_type !== 'logo') {
    const user = await resolveSessionUser(req, db);
    if (!user || user.pending_approval === 1 || (user.role === 'staff' && user.staff_ok !== 1)) {
      res.status(401).send('Authentification requise');
      return;
    }
    const space = resolveSpace(db, user, parseCookies(req));
    if (f.owner_type === 'resource') {
      const post = db.posts.find((p) => p.id === Number(f.owner_id));
      if (!post || (post.level !== space && user.role !== 'admin' && !isStaffOk(user))) {
        res.status(403).send('Accès refusé');
        return;
      }
    } else if (f.owner_type === 'message') {
      const msg = db.messages.find((m) => m.id === Number(f.owner_id));
      if (!msg || !canAccessScope(db, user, space, msg.scope)) {
        res.status(403).send('Accès refusé');
        return;
      }
    }
  }
  const buf = Buffer.from(f.data_base64, 'base64');
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Length', String(buf.length));
  const dl = req.query.download === '1';
  const safeName = f.name.replace(/["\\\r\n]/g, '_');
  res.setHeader('Content-Disposition', `${dl ? 'attachment' : 'inline'}; filename="${safeName}"`);
  res.setHeader('Cache-Control', f.owner_type === 'logo' ? 'public, max-age=86400' : 'private, no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (f.mime === 'application/pdf' && !dl) {
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'self'; frame-ancestors 'self'");
  } else {
    res.setHeader('Content-Security-Policy', 'sandbox');
  }
  res.send(buf);
}

async function buildBootstrapResponse(
  req: Request,
  db: Awaited<ReturnType<typeof getDb>>,
  overrides?: { userOverride?: DbUser | null; spaceOverride?: string }
) {
  const installed = db.users.some((u) => u.role === 'admin');
  const user =
    overrides?.userOverride !== undefined
      ? overrides.userOverride
      : installed
        ? await resolveSessionUser(req, db)
        : null;
  const cookies = parseCookies(req);
  const space = overrides?.spaceOverride
    ? overrides.spaceOverride
    : user
      ? resolveSpace(db, user, cookies)
      : db.promotions[0]?.code || 'L3';
  const leanView = user ? user.role === 'staff' || (user.role === 'admin' && space === ADM) : false;

  const classesByPromo: Record<string, typeof db.classes> = {};
  for (const c of db.classes) {
    (classesByPromo[c.promo] ||= []).push(c);
  }

  const promotions = [...db.promotions]
    .sort((a, b) => a.sort - b.sort)
    .map((p) => {
      const pq = getPromoQuotaStatus(db, p.code);
      const promoClassObjs = (classesByPromo[p.code] || [])
        .slice()
        .sort((a, b) => a.sort - b.sort || a.id - b.id);
      const classes = promoClassObjs.map((c) => c.name);
      const class_quotas: Record<
        string,
        { max_students: number; registered_count: number; remaining_slots: number | null; roster_count: number }
      > = {};
      for (const c of promoClassObjs) {
        const cq = getClassQuotaStatus(db, p.code, c.name);
        class_quotas[c.name] = {
          max_students: cq.max_students,
          registered_count: cq.registered_count,
          remaining_slots: cq.max_students > 0 ? cq.remaining_slots : null,
          roster_count: cq.roster.length,
        };
      }
      return {
        code: p.code,
        level: p.level,
        filiere: p.filiere,
        name: p.name,
        logo: p.logo,
        sort: p.sort,
        classes,
        max_students: pq.max_students,
        registered_count: pq.registered_count,
        remaining_slots: pq.max_students > 0 ? pq.remaining_slots : null,
        roster_count: pq.allowed_emails.length,
        class_quotas,
      };
    });

  if (!user) {
    return {
      installed,
      user: null,
      space,
      lean_view: false,
      academic_year: '',
      signup_open: db.settings.signup_open !== '0',
      signup_code_required: Boolean(db.settings.signup_code && db.settings.signup_code.length > 0),
      microsoft_oauth_enabled: isMicrosoftOAuthConfigured(),
      smtp_enabled: isEmailConfigured(),
      require_manual_approval: db.settings.require_manual_approval === '1',
      persistent_storage_configured: isPersistentStorageConfigured(),
      survey_open: false,
      ai_enabled: false,
      ai_has_key: false,
      ai_limit: 0,
      unread_notifications: 0,
      latest_notification_ts: 0,
      announcement: '',
      filieres: [],
      promotions,
      subjects: [],
    };
  }

  const filieres = [...db.filieres].sort((a, b) => a.sort - b.sort);
  const subjects = db.subjects
    .filter((s) => s.level === space)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
  const unreadNotifs = db.notifications.filter((n) => n.user_id === user.id && n.read_at === 0);
  const unread = unreadNotifs.length;
  const latestNotif = unreadNotifs.reduce<(typeof unreadNotifs)[number] | null>((best, n) => {
    if (!best) return n;
    if (n.created_at > best.created_at) return n;
    if (n.created_at === best.created_at && n.id > best.id) return n;
    return best;
  }, null);
  const latestNotifTs = latestNotif?.created_at || 0;

  const vapid = ensureVapidKeys(db);
  if (vapid.created) {
    await saveDb(db, { skipPushFlush: true });
  }

  return {
    installed,
    user: sanitizeSelfUser(user),
    space,
    lean_view: leanView,
    academic_year: db.settings.academic_year || '2025-2026',
    signup_open: db.settings.signup_open !== '0',
    signup_code_required: Boolean(db.settings.signup_code && db.settings.signup_code.length > 0),
    microsoft_oauth_enabled: isMicrosoftOAuthConfigured(),
    smtp_enabled: isEmailConfigured(),
    require_manual_approval: db.settings.require_manual_approval === '1',
    persistent_storage_configured: isPersistentStorageConfigured(),
    survey_open: db.settings.survey_open !== '0',
    ai_enabled: db.settings.ai_on !== '0',
    ai_has_key: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    ai_limit: Number(db.settings.ai_limit || 15),
    push_vapid_public_key: vapid.publicKey,
    unread_notifications: unread,
    latest_notification_ts: latestNotifTs,
    latest_notification: latestNotif
      ? {
          id: latestNotif.id,
          title: latestNotif.title,
          body: latestNotif.body,
          url: latestNotif.url,
          created_at: latestNotif.created_at,
        }
      : null,
    announcement: db.settings[`announcement_${space}`] || '',
    filieres,
    promotions,
    subjects,
  };
}

export async function bootstrap(req: Request, res: Response): Promise<void> {
  try {
    const db = await getDb();
    if (db.users.length > 0) {
      const now = nowSec();
      const beforeShop = db.shop_items.length;
      const beforeResets = db.password_resets.length;
      db.email_verifications ||= [];
      const beforeVerifs = db.email_verifications.length;
      purgeExpiredShop(db);
      liftExpiredSuspensions(db);
      db.password_resets = db.password_resets.filter((r) => r.expires_at >= now && r.attempts < 5);
      db.email_verifications = db.email_verifications.filter((v) => v.expires_at >= now && v.attempts < 5);
      const sweepsChanged = runNotificationSweeps(db);
      if (
        sweepsChanged ||
        db.shop_items.length !== beforeShop ||
        db.password_resets.length !== beforeResets ||
        db.email_verifications.length !== beforeVerifs
      ) {
        await saveDb(db);
      }
    }

    res.json(await buildBootstrapResponse(req, db));
  } catch (ex) {
    res.status(503).json({
      error: (ex as Error)?.message || 'Service temporairement indisponible.',
    });
  }
}

export async function install(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`install:${ip}`, 5, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const db = await getDb();
  if (db.users.some((u) => u.role === 'admin')) {
    res.status(409).json({ error: 'La plateforme est déjà installée.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  const password = String(req.body?.password || '');
  if (name.length < 2) {
    res.status(400).json({ error: 'Nom complet requis (2 caractères min).' });
    return;
  }
  if (!BASIC_EMAIL_RE.test(email)) {
    res.status(400).json({ error: ALLOWED_EMAIL_MSG });
    return;
  }
  const pwErr = validatePassword(password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }
  const kairosId = normalizeKairosId(req.body?.kairos_id);
  if (kairosId && kairosId.length < 2) {
    res.status(400).json({ error: 'Identifiant Kairos invalide (2 caractères minimum).' });
    return;
  }

  const now = nowSec();
  const pwHash = hashPassword(password);
  const uid = nextId(db, 'users');
  const admin: DbUser = {
    id: uid,
    email,
    name,
    password_hash: pwHash,
    role: 'admin',
    bio: 'Administrateur ESTM Entraide',
    klass: '',
    level: 'L3',
    filiere: 'GLAR',
    status: 'active',
    status_reason: '',
    status_until: 0,
    must_change_password: 0,
    journal_poster: 1,
    staff_role: '',
    staff_ok: 1,
    kairos_id: kairosId,
    created_at: now,
    last_login: now,
  };
  db.users.push(admin);
  secLog(db, ip, 'install_admin', `Premier administrateur (${email})`, uid);
  try {
    await saveDb(db, { strict: true });
  } catch (ex) {
    res.status(503).json({ error: (ex as Error).message });
    return;
  }

  const token = signSessionToken(uid, passwordVersion(pwHash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  setAppCookie(req, res, 'estm_space', ADM, 30 * 86400);
  res.json({
    ok: true,
    user: sanitizeSelfUser(admin),
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: admin, spaceOverride: ADM }),
  });
}

export async function installRestore(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`install-restore:${ip}`, 15, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const db = await getDb();
  if (db.users.some((u) => u.role === 'admin')) {
    res.status(409).json({ error: 'La plateforme est déjà installée.' });
    return;
  }

  try {
    let restored;
    const sqliteB64 = typeof req.body?.sqlite_base64 === 'string' ? req.body.sqlite_base64 : '';
    const gzipB64 = typeof req.body?.backup_gzip_base64 === 'string' ? req.body.backup_gzip_base64 : '';
    if (sqliteB64) {
      const buf = decodeBase64Upload(sqliteB64);
      if (!buf) {
        res.status(400).json({ error: 'Fichier SQLite invalide ou trop volumineux (18 Mo max).' });
        return;
      }
      restored = await parseSqliteBackupToDbState(buf);
    } else if (gzipB64) {
      restored = decodeGzipBackupCandidate(gzipB64);
    } else if (req.body?.backup !== undefined) {
      restored = validateJsonBackupCandidate(req.body.backup);
    } else {
      res.status(400).json({ error: 'Sélectionne un fichier .sqlite, .db ou .json valide.' });
      return;
    }

    secLog(restored, ip, 'install_restore', `${restored.users.length} compte(s) restauré(s)`);
    await saveDb(restored, { strict: true });
    replaceDbCache(restored);
    res.json({
      ok: true,
      users_count: restored.users.length,
      bootstrap: await buildBootstrapResponse(req, restored),
    });
  } catch (ex) {
    res.status(400).json({ error: (ex as Error).message || 'Impossible de lire ce fichier.' });
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const db = await getDb();
  liftExpiredSuspensions(db);
  const ip = clientIp(req);
  const now = nowSec();
  db.login_attempts = db.login_attempts.filter((a) => a.ts >= now - 600);
  const ipFails = db.login_attempts.filter((a) => a.ip === ip).length;
  if (ipFails >= 10) {
    secLog(db, ip, 'login_rate_limit', 'Trop de tentatives échouées');
    await saveDb(db);
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }

  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  const inputKairos = normalizeKairosId(req.body?.kairos_id);
  const password = String(req.body?.password || '');
  const remember = Boolean(req.body?.remember);
  const isBasicEmail = BASIC_EMAIL_RE.test(email);
  const canon = canonicalEmail(email);

  const user = isBasicEmail
    ? db.users.find((u) => canonicalEmail(u.email) === canon)
    : undefined;

  let kairosOk = false;
  if (user) {
    if (user.role === 'admin' || user.role === 'staff') {
      const expected = normalizeKairosId(user.kairos_id);
      kairosOk = expected ? inputKairos === expected : true;
    } else {
      const cq = getClassQuotaStatus(db, user.level, user.klass);
      const rosterEntry = cq.by_email_canon.get(canon);
      const expected = rosterEntry ? normalizeKairosId(rosterEntry.kairos_id) : normalizeKairosId(user.kairos_id);
      if (cq.roster.length > 0 && !rosterEntry) {
        kairosOk = false;
      } else if (expected) {
        kairosOk = inputKairos.length > 0 && inputKairos === expected;
        if (kairosOk && normalizeKairosId(user.kairos_id) !== expected) {
          user.kairos_id = expected;
        }
      } else {
        kairosOk = inputKairos === '';
      }
    }
  }

  if (!user || !kairosOk || !verifyPassword(password, user.password_hash)) {
    db.login_attempts.push({ ip, ts: now });
    secLog(db, ip, 'login_fail', `Échec pour ${(email || '?').slice(0, 80)}`);
    await saveDb(db);
    res.status(401).json({ error: GENERIC_LOGIN_ERR });
    return;
  }

  if (user.status === 'banned') {
    res.status(403).json({ error: `Ce compte est désactivé${user.status_reason ? ` : ${user.status_reason}` : '.'}` });
    return;
  }
  if (user.status === 'suspended') {
    const untilTxt = user.status_until > 0 ? ` jusqu'au ${new Date(user.status_until * 1000).toLocaleDateString('fr-FR')}` : '';
    res.status(403).json({ error: `Compte suspendu${untilTxt}${user.status_reason ? ` (${user.status_reason})` : ''}.` });
    return;
  }
  if (user.status === 'graduated') {
    res.status(403).json({ error: 'Ton cursus est terminé et archivé. Félicitations !' });
    return;
  }

  if (user.password_hash.startsWith('$2')) {
    user.password_hash = hashPassword(password);
  }
  db.login_attempts = db.login_attempts.filter((a) => a.ip !== ip);
  user.last_login = now;
  await saveDb(db);

  const token = signSessionToken(user.id, passwordVersion(user.password_hash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, remember ? 30 * 86400 : 86400);
  res.json({
    ok: true,
    user: sanitizeSelfUser(user),
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: user }),
  });
}

type ValidatedRegisterInput =
  | {
      ok: true;
      kind: 'staff';
      name: string;
      email: string;
      password: string;
      desk: DeskType;
    }
  | {
      ok: true;
      kind: 'student';
      name: string;
      email: string;
      kairosId: string;
      password: string;
      promoCode: string;
      promoName: string;
      filiere: string;
      klass: string;
    }
  | { ok: false; status: number; error: string };

function validateRegisterInput(db: Awaited<ReturnType<typeof getDb>>, body: Record<string, unknown> | undefined): ValidatedRegisterInput {
  if (db.settings.signup_open === '0') {
    return { ok: false, status: 403, error: 'Les inscriptions sont actuellement fermées.' };
  }
  const reqCode = (db.settings.signup_code || '').trim();
  if (reqCode && String(body?.signup_code || '').trim() !== reqCode) {
    return { ok: false, status: 403, error: "Code d'inscription incorrect." };
  }

  const kind = body?.kind === 'staff' ? 'staff' : 'student';
  const name = String(body?.name || '').trim().slice(0, 80);
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 120);
  const password = String(body?.password || '');

  if (name.length < 2) {
    return { ok: false, status: 400, error: 'Indique ton prénom et ton nom.' };
  }
  const pwErr = validatePassword(password);
  if (pwErr) {
    return { ok: false, status: 400, error: pwErr };
  }

  if (kind === 'staff') {
    if (!isValidRosterEmail(email)) {
      return { ok: false, status: 400, error: ALLOWED_EMAIL_MSG };
    }
    const canon = canonicalEmail(email);
    if (db.users.some((u) => canonicalEmail(u.email) === canon)) {
      return {
        ok: false,
        status: 400,
        error: "Impossible de créer un compte avec cette adresse. Si tu as déjà un compte, connecte-toi.",
      };
    }
    const desk = String(body?.desk || '') as DeskType;
    if (!DESKS[desk]) {
      return { ok: false, status: 400, error: 'Choisis ton pôle (Accueil ou Communication).' };
    }
    return { ok: true, kind: 'staff', name, email, password, desk };
  }

  const promoCode = String(body?.promo || '');
  const promo = db.promotions.find((p) => p.code === promoCode);
  if (!promo) {
    return { ok: false, status: 400, error: 'Choisis ta promotion.' };
  }
  const validClasses = formatClassesForPromo(db, promo.code);
  const rawKlass = String(body?.klass || '');
  const klass = validClasses.length === 1 ? validClasses[0] : rawKlass || validClasses[0] || '';
  if (validClasses.length > 1 && !validClasses.includes(klass)) {
    return { ok: false, status: 400, error: 'Choisis ta classe.' };
  }
  const kairosId = normalizeKairosId(body?.kairos_id);

  // Security: verify email format, Kairos ID match in this class roster, class quota, and uniqueness
  // Return a single generic error without revealing which check failed.
  if (!isValidRosterEmail(email) || kairosId.length < 2) {
    return { ok: false, status: 403, error: GENERIC_REGISTER_REJECT_MSG };
  }

  const canon = canonicalEmail(email);
  const classQuota = getClassQuotaStatus(db, promo.code, klass);
  const rosterEntry = classQuota.by_email_canon.get(canon);
  const emailTaken = db.users.some((u) => canonicalEmail(u.email) === canon);
  const kairosTaken = db.users.some((u) => normalizeKairosId(u.kairos_id) === kairosId);

  if (
    classQuota.max_students <= 0 ||
    classQuota.roster.length === 0 ||
    classQuota.remaining_slots <= 0 ||
    !rosterEntry ||
    normalizeKairosId(rosterEntry.kairos_id) !== kairosId ||
    emailTaken ||
    kairosTaken
  ) {
    return { ok: false, status: 403, error: GENERIC_REGISTER_REJECT_MSG };
  }

  return {
    ok: true,
    kind: 'student',
    name,
    email,
    kairosId,
    password,
    promoCode: promo.code,
    promoName: promo.name,
    filiere: promo.filiere,
    klass,
  };
}

function hashVerificationCode(db: Awaited<ReturnType<typeof getDb>>, email: string, code: string): string {
  return crypto.createHmac('sha256', sessionSecret(db)).update(`reg:${email}:${code}`).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function sendRegisterCode(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`register-code:${ip}`, 8, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }

  const db = await getDb();
  db.email_verifications ||= [];
  const validated = validateRegisterInput(db, req.body as Record<string, unknown> | undefined);
  if (!validated.ok) {
    res.status(validated.status).json({ error: validated.error });
    return;
  }

  if (!isEmailConfigured()) {
    secLog(db, ip, 'register_email_unconfigured', validated.email);
    await saveDb(db);
    res.status(503).json({
      error:
        "L'envoi de codes par e-mail (SMTP) n'est pas configuré sur le serveur. Utilise la création avec validation administrative.",
    });
    return;
  }

  const now = nowSec();
  const canon = canonicalEmail(validated.email);
  db.email_verifications = db.email_verifications.filter((v) => v.expires_at >= now && v.attempts < 5);
  const existing = db.email_verifications.find((v) => canonicalEmail(v.email) === canon);

  if (existing) {
    if (now - existing.last_sent_at < 60) {
      const waitSec = 60 - (now - existing.last_sent_at);
      res.status(429).json({
        error: `Un code vient déjà d'être envoyé. Patiente ${waitSec} s avant d'en demander un autre.`,
      });
      return;
    }
    if (now - existing.created_at < 1800 && existing.send_count >= 5) {
      res.status(429).json({
        error: "Trop de codes demandés pour cette adresse. Réessaie dans une trentaine de minutes.",
      });
      return;
    }
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashVerificationCode(db, canon, code);

  try {
    await sendRegistrationCodeEmail(validated.email, code, validated.name);
  } catch (ex) {
    if (ex instanceof EmailNotConfiguredError) {
      res.status(503).json({ error: ex.message });
      return;
    }
    console.error('[SMTP] Erreur envoi code vérification inscription:', (ex as Error).message);
    secLog(db, ip, 'register_code_send_fail', validated.email);
    await saveDb(db);
    res.status(502).json({
      error: "Impossible d'envoyer l'e-mail de vérification pour le moment. Vérifie ton adresse ou réessaie plus tard.",
    });
    return;
  }

  const nextSendCount = existing && now - existing.created_at < 1800 ? existing.send_count + 1 : 1;
  const createdAt = existing && now - existing.created_at < 1800 ? existing.created_at : now;

  db.email_verifications = db.email_verifications.filter((v) => canonicalEmail(v.email) !== canon);
  db.email_verifications.push({
    email: canon,
    code_hash: codeHash,
    attempts: 0,
    send_count: nextSendCount,
    created_at: createdAt,
    last_sent_at: now,
    expires_at: now + 900,
  });

  secLog(db, ip, 'register_code_sent', validated.email);
  await saveDb(db);
  res.json({
    ok: true,
    message: `Un code de vérification à 6 chiffres a été envoyé à ${validated.email}.`,
  });
}

export async function register(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`register:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const db = await getDb();
  db.email_verifications ||= [];
  const validated = validateRegisterInput(db, req.body as Record<string, unknown> | undefined);
  if (!validated.ok) {
    res.status(validated.status).json({ error: validated.error });
    return;
  }

  const now = nowSec();
  const canon = canonicalEmail(validated.email);
  const microsoftToken = typeof req.body?.microsoft_token === 'string' ? req.body.microsoft_token.trim() : '';
  const smtpActive = isEmailConfigured();
  let verifiedViaMicrosoft = false;
  let verifiedViaEmailCode = false;

  if (microsoftToken) {
    const msVerified = verifyMicrosoftVerifiedEmailToken(db, microsoftToken);
    if (!msVerified || canonicalEmail(msVerified.email) !== canon) {
      res.status(400).json({
        error: 'Validation Microsoft expirée ou adresse différente.',
      });
      return;
    }
    verifiedViaMicrosoft = true;
    db.email_verifications = db.email_verifications.filter((v) => canonicalEmail(v.email) !== canon);
  } else if (smtpActive) {
    const verificationCode = String(req.body?.verification_code || '').trim();
    if (!/^\d{6}$/.test(verificationCode)) {
      res.status(400).json({ error: 'Saisis le code de vérification à 6 chiffres reçu par e-mail.' });
      return;
    }

    db.email_verifications = db.email_verifications.filter((v) => v.expires_at >= now && v.attempts < 5);
    const pending = db.email_verifications.find((v) => canonicalEmail(v.email) === canon);
    if (!pending) {
      res.status(400).json({ error: 'Code de vérification expiré ou introuvable. Demande un nouveau code.' });
      return;
    }

    const expectedHash = hashVerificationCode(db, canon, verificationCode);
    if (!timingSafeHexEqual(expectedHash, pending.code_hash)) {
      pending.attempts += 1;
      if (pending.attempts >= 5) {
        db.email_verifications = db.email_verifications.filter((v) => canonicalEmail(v.email) !== canon);
        secLog(db, ip, 'register_code_locked', validated.email);
        await saveDb(db);
        res.status(400).json({ error: 'Trop de codes incorrects. Demande un nouveau code de vérification.' });
        return;
      }
      await saveDb(db);
      res.status(400).json({ error: 'Code de vérification incorrect.' });
      return;
    }

    verifiedViaEmailCode = true;
    db.email_verifications = db.email_verifications.filter((v) => canonicalEmail(v.email) !== canon);
  }

  const pwHash = hashPassword(validated.password);
  const uid = nextId(db, 'users');

  if (validated.kind === 'staff') {
    const staffUser: DbUser = {
      id: uid,
      email: validated.email,
      name: validated.name,
      password_hash: pwHash,
      role: 'staff',
      bio: DESKS[validated.desk],
      klass: '',
      level: ADM,
      filiere: '',
      status: 'active',
      status_reason: '',
      status_until: 0,
      must_change_password: 0,
      journal_poster: 1,
      staff_role: validated.desk,
      staff_ok: 0,
      pending_approval: 0,
      created_at: now,
      last_login: now,
    };
    db.users.push(staffUser);
    for (const ad of db.users.filter((u) => u.role === 'admin' && u.status === 'active')) {
      notifyUser(
        db,
        ad.id,
        'staff_pending',
        'Nouvelle demande responsable',
        `${validated.name} (${validated.email}) souhaite rejoindre le pôle ${DESKS[validated.desk]}.`,
        '/?page=admin'
      );
    }
    secLog(
      db,
      ip,
      'register_staff',
      `${validated.name} (${DESKS[validated.desk]})${verifiedViaMicrosoft ? ' via Microsoft' : verifiedViaEmailCode ? ' via code e-mail' : ''}`,
      uid
    );
    await saveDb(db, { strict: true });
    const token = signSessionToken(uid, passwordVersion(pwHash), now, sessionSecret(db));
    setAppCookie(req, res, 'estm_sid', token, 86400);
    res.json({
      ok: true,
      user: sanitizeSelfUser(staffUser),
      bootstrap: await buildBootstrapResponse(req, db, { userOverride: staffUser }),
    });
    return;
  }

  // Without SMTP proof of inbox ownership (or when manual approval is forced), hold students in pending approval
  const manualApprovalRequired =
    db.settings.require_manual_approval === '1' || (!verifiedViaMicrosoft && !verifiedViaEmailCode);

  const stu: DbUser = {
    id: uid,
    email: validated.email,
    name: validated.name,
    password_hash: pwHash,
    role: 'student',
    bio: '',
    klass: validated.klass,
    level: validated.promoCode,
    filiere: validated.filiere,
    status: 'active',
    status_reason: '',
    status_until: 0,
    must_change_password: 0,
    journal_poster: 0,
    staff_role: '',
    staff_ok: 1,
    pending_approval: manualApprovalRequired ? 1 : 0,
    kairos_id: validated.kairosId,
    created_at: now,
    last_login: now,
  };
  db.users.push(stu);

  if (manualApprovalRequired) {
    for (const ad of db.users.filter((u) => u.role === 'admin' && u.status === 'active')) {
      notifyUser(
        db,
        ad.id,
        'student_pending',
        'Inscription étudiant à valider',
        `${validated.name} (${validated.email} · Kairos ${validated.kairosId}) demande l’accès à ${validated.promoName}${validated.klass ? ` Cl. ${validated.klass}` : ''}.`,
        '/?page=admin'
      );
    }
  }

  secLog(
    db,
    ip,
    'register_student',
    `${validated.name} (${validated.promoName}${validated.klass ? ` Cl. ${validated.klass}` : ''} · ${validated.kairosId})${manualApprovalRequired ? ' [en attente validation]' : verifiedViaEmailCode ? ' [code e-mail]' : verifiedViaMicrosoft ? ' [Microsoft]' : ''}`,
    uid
  );
  await saveDb(db, { strict: true });

  const token = signSessionToken(uid, passwordVersion(pwHash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  res.json({
    ok: true,
    user: sanitizeSelfUser(stu),
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: stu }),
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  setAppCookie(req, res, 'estm_sid', '', 0);
  setAppCookie(req, res, 'estm_space', '', 0);
  const db = await getDb();
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  if (endpoint && Array.isArray(db.push_subscriptions)) {
    const before = db.push_subscriptions.length;
    db.push_subscriptions = db.push_subscriptions.filter((s) => s.endpoint !== endpoint);
    if (db.push_subscriptions.length !== before) {
      await saveDb(db, { skipPushFlush: true });
    }
  }
  res.json({
    ok: true,
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: null }),
  });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`forgot:${ip}`, 6, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de demandes. Réessaie dans quelques minutes.' });
    return;
  }
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  if (!BASIC_EMAIL_RE.test(email)) {
    res.status(400).json({ error: ALLOWED_EMAIL_MSG });
    return;
  }
  const db = await getDb();
  const now = nowSec();
  db.password_resets = db.password_resets.filter((r) => r.expires_at >= now && r.attempts < 5);

  const canon = canonicalEmail(email);
  const u = db.users.find((x) => canonicalEmail(x.email) === canon && x.status === 'active');
  let mailSent = false;

  if (u) {
    const existingRecent = db.password_resets.find((r) => r.user_id === u.id && now - r.created_at < 300);
    let code = existingRecent?.code_plain || '';
    let shouldNotify = false;

    if (!existingRecent) {
      code = String(crypto.randomInt(100000, 999999));
      const hash = crypto.createHmac('sha256', sessionSecret(db)).update(`pwd:${u.id}:${code}`).digest('hex');
      db.password_resets = db.password_resets.filter((r) => r.user_id !== u.id);
      db.password_resets.push({
        user_id: u.id,
        code_hash: hash,
        code_plain: code,
        attempts: 0,
        created_at: now,
        expires_at: now + 3600,
      });
      shouldNotify = true;
    } else if (now - existingRecent.created_at >= 15) {
      existingRecent.created_at = now;
      shouldNotify = true;
    }

    if (shouldNotify && code) {
      if (isEmailConfigured()) {
        try {
          await sendPasswordResetCodeEmail(u.email, code, u.name);
          mailSent = true;
        } catch (ex) {
          const errMsg = (ex as Error).message || 'Erreur SMTP';
          console.error('[SMTP] Erreur envoi code reset:', errMsg);
          secLog(db, ip, 'forgot_mail_fail', `${u.email} (${errMsg.slice(0, 100)})`, u.id);
        }
      }

      const roleDetail =
        u.role === 'staff'
          ? u.staff_role === 'accueil'
            ? 'Accueil et orientation'
            : 'Communication'
          : u.role === 'admin'
            ? 'Administrateur'
            : `${promoName(db, u.level)}${u.klass ? ` Cl. ${u.klass}` : ''}`;

      const deliveryInfo = mailSent
        ? 'E-mail automatique envoyé.'
        : 'Envoi auto indisponible — envoie-lui son code par e-mail.';

      for (const ad of db.users.filter((x) => x.role === 'admin' && x.status === 'active')) {
        notifyUser(
          db,
          ad.id,
          'reset',
          'Mot de passe oublié — Demande réelle',
          `${u.name} (${roleDetail} · ${u.email}) demande son code : ${code}. ${deliveryInfo}`,
          '/?page=admin&tab=resets'
        );
      }
      secLog(db, ip, 'forgot_request', `${u.email} [${mailSent ? 'mail_auto_ok' : 'admin_relais'}]`, u.id);
      await saveDb(db, { strict: true });
    }
  }

  res.json({
    ok: true,
    mail_sent: mailSent,
    message: mailSent
      ? "Un code de réinitialisation à 6 chiffres vient d'être envoyé automatiquement à ton adresse e-mail. L'administration a aussi été notifiée si tu rencontres un problème."
      : "Ta demande a bien été transmise à l'administrateur, qui peut t'envoyer ton code directement par e-mail.",
  });
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`reset:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const db = await getDb();
  const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  const code = String(req.body?.code || '').trim();
  const password = String(req.body?.password || '');

  if (!BASIC_EMAIL_RE.test(email)) {
    res.status(400).json({ error: ALLOWED_EMAIL_MSG });
    return;
  }

  const canon = canonicalEmail(email);
  if (!checkRateLimit(`reset-email:${canon}`, 8, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const u = db.users.find((x) => canonicalEmail(x.email) === canon);
  const reset = u ? db.password_resets.find((r) => r.user_id === u.id) : null;
  const now = nowSec();
  if (!u || !reset || reset.expires_at < now || reset.attempts >= 5) {
    res.status(400).json({ error: 'Code invalide ou expiré.' });
    return;
  }

  const hmacHash = crypto.createHmac('sha256', sessionSecret(db)).update(`pwd:${u.id}:${code}`).digest('hex');
  const legacyHash = crypto.createHash('sha256').update(code).digest('hex');
  const codeValid = timingSafeHexEqual(hmacHash, reset.code_hash) || timingSafeHexEqual(legacyHash, reset.code_hash);
  if (!codeValid) {
    reset.attempts += 1;
    if (reset.attempts >= 5) {
      db.password_resets = db.password_resets.filter((r) => r.user_id !== u.id);
    }
    await saveDb(db);
    res.status(400).json({ error: 'Code invalide ou expiré.' });
    return;
  }

  const pwErr = validatePassword(password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }

  u.password_hash = hashPassword(password);
  u.must_change_password = 0;
  u.min_session_ts = now;
  u.last_login = now;
  db.password_resets = db.password_resets.filter((r) => r.user_id !== u.id);
  secLog(db, ip, 'password_reset', `Réinitialisé pour ${u.email}`, u.id);
  await saveDb(db);

  const token = signSessionToken(u.id, passwordVersion(u.password_hash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  res.json({
    ok: true,
    user: sanitizeSelfUser(u),
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: u }),
  });
}

export async function updateEmail(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`email-update:${ip}`, 8, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }
  const db = await getDb();
  const emailOld = String(req.body?.email_old || '').trim().toLowerCase().slice(0, 120);
  const emailNew = String(req.body?.email_new || '').trim().toLowerCase().slice(0, 120);
  const password = String(req.body?.password || '');

  const u = db.users.find((x) => canonicalEmail(x.email) === canonicalEmail(emailOld));
  if (!u || !verifyPassword(password, u.password_hash)) {
    res.status(401).json({ error: 'Identifiants incorrects.' });
    return;
  }
  if (u.status !== 'active') {
    res.status(403).json({ error: 'Ce compte n’est pas actif.' });
    return;
  }
  if (!isValidRosterEmail(emailNew)) {
    res.status(400).json({ error: ALLOWED_EMAIL_MSG });
    return;
  }
  const newCanon = canonicalEmail(emailNew);
  if (u.role === 'student' || u.role === 'manager') {
    const cq = getClassQuotaStatus(db, u.level, u.klass);
    if (cq.roster.length > 0) {
      const entry = cq.by_email_canon.get(newCanon);
      if (!entry || (u.kairos_id && normalizeKairosId(entry.kairos_id) !== normalizeKairosId(u.kairos_id))) {
        res.status(403).json({ error: 'Impossible de valider cette adresse pour ta classe.' });
        return;
      }
    }
  }
  if (db.users.some((x) => x.id !== u.id && canonicalEmail(x.email) === newCanon)) {
    res.status(400).json({ error: 'Cette adresse e-mail ne peut pas être utilisée.' });
    return;
  }

  u.email = emailNew;
  const now = nowSec();
  u.last_login = now;
  secLog(db, ip, 'email_update', `${emailOld} -> ${emailNew}`, u.id);
  await saveDb(db);

  const token = signSessionToken(u.id, passwordVersion(u.password_hash), now, sessionSecret(db));
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  res.json({
    ok: true,
    user: sanitizeSelfUser(u),
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: u }),
  });
}

export async function switchSpace(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Réservé à l’administrateur.' });
    return;
  }
  const space = String(req.body?.space || ADM);
  if (space !== ADM && !db.promotions.some((p) => p.code === space)) {
    res.status(400).json({ error: 'Espace invalide.' });
    return;
  }
  setAppCookie(req, res, 'estm_space', space, 30 * 86400);
  res.json({
    ok: true,
    space,
    bootstrap: await buildBootstrapResponse(req, db, { userOverride: user, spaceOverride: space }),
  });
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMicrosoftPopupHtml(options: {
  ok: boolean;
  title: string;
  message: string;
  payload: Record<string, unknown>;
  targetOrigin?: string;
}): string {
  const safeJson = JSON.stringify(options.payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  let validatedOrigin = '';
  if (options.targetOrigin) {
    try {
      const u = new URL(options.targetOrigin);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        validatedOrigin = u.origin;
      }
    } catch {
      validatedOrigin = '';
    }
  }
  const safeOrigin = validatedOrigin ? JSON.stringify(validatedOrigin).replace(/</g, '\\u003c') : 'window.location.origin';
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlText(options.title)} — ESTM Entraide</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f4f7fb;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px;}
    .card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;max-width:420px;width:100%;text-align:center;box-shadow:0 12px 30px rgba(15,23,42,.08);}
    .badge{display:inline-block;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${options.ok ? '#e6f6ef' : '#fee2e2'};color:${options.ok ? '#0d7a5f' : '#b91c1c'};margin-bottom:12px;}
    h1{font-size:18px;margin:0 0 8px;}
    p{font-size:14px;color:#475569;margin:0 0 18px;line-height:1.5;}
    button{background:#2a39d4;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer;font-size:13px;}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${options.ok ? 'Microsoft / Teams' : 'Connexion interrompue'}</div>
    <h1>${escapeHtmlText(options.title)}</h1>
    <p>${escapeHtmlText(options.message)}</p>
    <button type="button" onclick="window.close()">Fermer cette fenêtre</button>
  </div>
  <script>
    (function () {
      var payload = ${safeJson};
      var targetOrigin = ${safeOrigin};
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var ch = new BroadcastChannel('estm_ms_oauth');
          ch.postMessage(payload);
          ch.close();
        }
      } catch (_) {}
      try {
        localStorage.setItem('estm_ms_oauth_result', JSON.stringify({ ts: Date.now(), nonce: Math.random(), payload: payload }));
      } catch (_) {}
      try {
        if (window.opener && !window.opener.closed && targetOrigin && targetOrigin !== '*') {
          window.opener.postMessage(payload, targetOrigin);
          setTimeout(function () { window.close(); }, ${options.ok ? 250 : 1800});
        }
      } catch (_) {}
    })();
  </script>
</body>
</html>`;
}

export async function microsoftAuthUrl(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`ms-url:${ip}`, 30, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de demandes. Réessaie dans quelques minutes.' });
    return;
  }
  if (!isMicrosoftOAuthConfigured()) {
    res.status(503).json({
      error:
        "La connexion Microsoft (Teams) n'est pas encore activée sur le serveur (MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET manquants).",
    });
    return;
  }
  const db = await getDb();
  const mode = req.query.mode === 'register' ? 'register' : 'login';
  const url = buildMicrosoftAuthorizeUrl(db, req, mode);
  await saveDb(db);
  res.json({ url });
}

export async function registerMicrosoftStart(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`ms-reg-start:${ip}`, 20, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de demandes. Réessaie dans quelques minutes.' });
    return;
  }
  if (!isMicrosoftOAuthConfigured()) {
    res.status(503).json({
      error:
        "La vérification via Microsoft Teams n'est pas encore activée sur le serveur (variables Microsoft manquantes).",
    });
    return;
  }
  const db = await getDb();
  const validated = validateRegisterInput(db, req.body as Record<string, unknown> | undefined);
  if (!validated.ok) {
    res.status(validated.status).json({ error: validated.error });
    return;
  }
  const url = buildMicrosoftAuthorizeUrl(db, req, 'register', validated.email);
  await saveDb(db);
  res.json({ url });
}

const MS_REGISTER_FAIL_MSG =
  "Vérification Microsoft Teams impossible. Crée d'abord un compte Microsoft Teams avec ton adresse de l'école (@estm.edu.sn) pour pouvoir créer ton compte sur ESTM Entraide.";

function formatMicrosoftDiagnosticError(
  oauthErr: string,
  oauthErrDesc: string,
  redirectUri: string,
  mode: 'login' | 'register'
): string {
  const combined = `${oauthErr} ${oauthErrDesc}`;
  if (combined.includes('AADSTS50011')) {
    return `URL de redirection non autorisée dans Azure (AADSTS50011). Ajoute exactement « ${redirectUri} » dans Azure Portal → Authentification → URI de redirection Web.`;
  }
  if (combined.includes('AADSTS50194')) {
    return 'Application Azure en locataire unique (AADSTS50194). Dans Azure Portal → Authentification, choisis « Comptes dans tout annuaire organisationnel (Multilocataire) » ou vérifie MICROSOFT_TENANT_ID sur Vercel.';
  }
  if (combined.includes('AADSTS50020')) {
    return "Compte refusé par le locataire Azure (AADSTS50020). Assure-toi que l'application Azure accepte les comptes @estm.edu.sn (Multilocataire) et que ton compte Microsoft Teams scolaire est actif.";
  }
  if (combined.includes('AADSTS65001') || combined.includes('consent_required') || combined.includes('admin_consent')) {
    return 'Consentement administrateur requis sur Azure (AADSTS65001). Vérifie les autorisations API (openid, profile, email) dans Azure Portal.';
  }
  if (combined.includes('AADSTS7000215') || combined.includes('invalid_client')) {
    return 'Secret client Microsoft invalide (AADSTS7000215). Vérifie que MICROSOFT_CLIENT_SECRET sur Vercel contient bien la « Valeur » du secret et non son ID.';
  }
  if (combined.includes('AADSTS700016')) {
    return 'Application Azure introuvable dans ce locataire (AADSTS700016). Vérifie MICROSOFT_CLIENT_ID et MICROSOFT_TENANT_ID sur Vercel.';
  }
  if (oauthErr === 'access_denied' || oauthErr === 'user_cancelled') {
    return mode === 'register'
      ? MS_REGISTER_FAIL_MSG
      : 'Connexion annulée ou compte Microsoft non reconnu.';
  }
  if (oauthErrDesc) {
    return `Erreur Microsoft (${oauthErr || 'OAuth'}) : ${oauthErrDesc.slice(0, 220)}`;
  }
  return mode === 'register' ? MS_REGISTER_FAIL_MSG : 'Erreur Microsoft lors de la connexion.';
}

export async function microsoftAuthCallback(req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const sendErrorHtml = (msg: string, targetOrigin?: string) => {
    res.status(200).send(
      renderMicrosoftPopupHtml({
        ok: false,
        title: 'Vérification Microsoft impossible',
        message: msg,
        payload: { type: 'OAUTH_MICROSOFT_ERROR', error: msg },
        targetOrigin,
      })
    );
  };

  if (!isMicrosoftOAuthConfigured()) {
    sendErrorHtml("La connexion Microsoft n'est pas configurée sur le serveur.");
    return;
  }

  const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const rawState = typeof req.query.state === 'string' ? req.query.state : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';

  const db = await getDb();
  const state = verifyMicrosoftState(db, rawState);
  if (!state) {
    sendErrorHtml('Session Microsoft expirée ou invalide. Ferme cette fenêtre et réessaie.');
    return;
  }

  if (oauthErr) {
    console.error('[Microsoft OAuth] callback error:', oauthErr, oauthErrDesc);
    const friendly = formatMicrosoftDiagnosticError(oauthErr, oauthErrDesc, state.redirectUri, state.mode);
    sendErrorHtml(friendly, state.openerOrigin);
    return;
  }

  if (!code) {
    sendErrorHtml(state.mode === 'register' ? MS_REGISTER_FAIL_MSG : "Code d'autorisation Microsoft manquant.", state.openerOrigin);
    return;
  }

  try {
    const profile = await exchangeMicrosoftCodeForProfile(code, state.redirectUri);
    const email = profile.email.toLowerCase();
    const ip = clientIp(req);
    const now = nowSec();
    liftExpiredSuspensions(db);

    if (state.mode === 'register' && state.expectedEmail && email !== state.expectedEmail) {
      sendErrorHtml(
        `Le compte Microsoft connecté (${email}) ne correspond pas à l'e-mail saisi (${state.expectedEmail}). Connecte-toi avec ${state.expectedEmail} ou crée ton compte Microsoft Teams avec l'e-mail de l'école.`,
        state.openerOrigin
      );
      return;
    }

    const existing = db.users.find((u) => u.email.toLowerCase() === email);
    if (existing) {
      if (state.mode === 'register') {
        sendErrorHtml(
          `Un compte ESTM Entraide existe déjà pour ${email}. Reviens à l'écran de connexion pour te connecter avec ton e-mail et ton mot de passe.`,
          state.openerOrigin
        );
        return;
      }
      if (existing.status === 'banned') {
        sendErrorHtml(
          `Ce compte est désactivé${existing.status_reason ? ` : ${existing.status_reason}` : '.'}`,
          state.openerOrigin
        );
        return;
      }
      if (existing.status === 'suspended') {
        const untilTxt =
          existing.status_until > 0
            ? ` jusqu'au ${new Date(existing.status_until * 1000).toLocaleDateString('fr-FR')}`
            : '';
        sendErrorHtml(
          `Compte suspendu${untilTxt}${existing.status_reason ? ` (${existing.status_reason})` : ''}.`,
          state.openerOrigin
        );
        return;
      }
      if (existing.status === 'graduated') {
        sendErrorHtml('Ton cursus est terminé et archivé. Félicitations !', state.openerOrigin);
        return;
      }

      existing.last_login = now;
      secLog(db, ip, 'login_microsoft', email, existing.id);
      await saveDb(db);

      const sessionToken = signSessionToken(
        existing.id,
        passwordVersion(existing.password_hash),
        now,
        sessionSecret(db)
      );
      setAppCookie(req, res, 'estm_sid', sessionToken, 30 * 86400);
      const exchangeCode = createMicrosoftHandoffToken(
        db,
        existing.id,
        passwordVersion(existing.password_hash),
        now
      );

      res.status(200).send(
        renderMicrosoftPopupHtml({
          ok: true,
          title: 'Connexion réussie',
          message: `Bienvenue ${existing.name} ! Retour vers ESTM Entraide...`,
          payload: { type: 'OAUTH_MICROSOFT_SUCCESS', exchange_code: exchangeCode },
          targetOrigin: state.openerOrigin,
        })
      );
      return;
    }

    if (!email.endsWith('@estm.edu.sn')) {
      sendErrorHtml(
        state.mode === 'register'
          ? MS_REGISTER_FAIL_MSG
          : `Le compte ${email} n'appartient pas au domaine scolaire @estm.edu.sn.`,
        state.openerOrigin
      );
      return;
    }

    const installed = db.users.some((u) => u.role === 'admin');
    if (!installed) {
      sendErrorHtml(
        "La plateforme doit d'abord être initialisée par un administrateur.",
        state.openerOrigin
      );
      return;
    }
    if (db.settings.signup_open === '0') {
      sendErrorHtml('Les inscriptions sont actuellement fermées.', state.openerOrigin);
      return;
    }

    const verifiedToken = createMicrosoftVerifiedEmailToken(db, email, profile.name);
    secLog(db, ip, 'microsoft_email_verified', email);
    await saveDb(db);

    res.status(200).send(
      renderMicrosoftPopupHtml({
        ok: true,
        title: 'Adresse ESTM vérifiée',
        message: `${email} confirmé via Microsoft Teams. Finalise ton profil dans la fenêtre ESTM Entraide.`,
        payload: {
          type: 'OAUTH_MICROSOFT_VERIFIED',
          verified_token: verifiedToken,
          email,
          name: profile.name,
        },
        targetOrigin: state.openerOrigin,
      })
    );
  } catch (ex) {
    const rawMsg = (ex as Error).message || 'Impossible de valider ton compte Microsoft.';
    console.error('[Microsoft OAuth] exchange error:', rawMsg);
    const friendly = rawMsg.includes('AADSTS') || rawMsg.includes('invalid_client')
      ? formatMicrosoftDiagnosticError('', rawMsg, state.redirectUri, state.mode)
      : rawMsg;
    sendErrorHtml(friendly, state.openerOrigin);
  }
}

export async function microsoftAuthComplete(req: Request, res: Response): Promise<void> {
  const ip = clientIp(req);
  if (!checkRateLimit(`ms-complete:${ip}`, 20, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    return;
  }

  const db = await getDb();
  const exchangeCode = String(req.body?.exchange_code || '').trim();
  const payload = consumeMicrosoftHandoffToken(db, exchangeCode);
  if (!payload) {
    res.status(401).json({ error: 'Jeton de connexion Microsoft expiré ou invalide.' });
    return;
  }

  const user = db.users.find((u) => u.id === payload.uid);
  if (!user || passwordVersion(user.password_hash) !== payload.pwv || user.status !== 'active') {
    res.status(401).json({ error: 'Compte introuvable ou inactif.' });
    return;
  }

  const token = signSessionToken(
    user.id,
    passwordVersion(user.password_hash),
    nowSec(),
    sessionSecret(db)
  );
  setAppCookie(req, res, 'estm_sid', token, 30 * 86400);
  res.json({ ok: true, user: sanitizeSelfUser(user) });
}

