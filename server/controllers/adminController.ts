import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  canonicalEmail,
  type ClassRosterEntry,
  type DbState,
  type DbUser,
  getClassQuotaStatus,
  getPromoQuotaStatus,
  hashPassword,
  hasGmailPlusAlias,
  isValidRosterEmail,
  LEVELS,
  nextId,
  normalizeKairosId,
  normalizeSubjectSemester,
  replaceDbCache,
  resolveDefaultPromoLogo,
  sanitizeSelfUser,
  saveDb,
  sessionSecret,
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
  auditLog,
  notifyUser,
  nowSec,
  promoName,
  secLog,
  validateAndBuildStoredFile,
} from '../models/domainModel.ts';
import { clientIp, requireAuth } from '../middleware/authMiddleware.ts';

export async function getAdminOverview(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Réservé aux administrateurs.' });
    return;
  }
  const users = db.users.map(sanitizeSelfUser);
  const now = nowSec();
  db.password_resets = db.password_resets.filter((r) => r.expires_at >= now && r.attempts < 5);
  const resets = db.password_resets.map((r) => {
    const ru = db.users.find((u) => u.id === r.user_id);
    const roleDetail =
      ru?.role === 'staff'
        ? ru.staff_role === 'accueil'
          ? 'Accueil & orientation'
          : 'Communication'
        : ru?.role === 'admin'
          ? 'Administrateur'
          : promoName(db, ru?.level || '');
    return {
      user_id: r.user_id,
      user_name: ru?.name || 'Membre',
      user_email: ru?.email || '',
      user_role: ru?.role || 'student',
      user_promo: roleDetail,
      user_klass: ru?.klass || '',
      code_plain: r.code_plain,
      created_at: r.created_at,
      expires_at: r.expires_at,
    };
  });
  const secUsers = new Map(db.users.map((u) => [u.id, u.name]));
  const security_log = [...db.security_log]
    .sort((a, b) => b.id - a.id)
    .slice(0, 120)
    .map((s) => ({ ...s, user_name: s.user_id ? secUsers.get(s.user_id) || '' : '' }));

  const audit_log = [...db.audit_log].sort((a, b) => b.id - a.id).slice(0, 80);
  const year_archives = [...db.year_archives].sort((a, b) => b.id - a.id).map((ar) => ({
    ...ar,
    students: db.year_students.filter((s) => s.archive_id === ar.id),
  }));

  const promo_rosters = [...db.promotions]
    .sort((a, b) => a.sort - b.sort)
    .map((p) => {
      const q = getPromoQuotaStatus(db, p.code);
      const promoClasses = db.classes
        .filter((c) => c.promo === p.code)
        .sort((a, b) => a.sort - b.sort || a.id - b.id);
      const classes = promoClasses.map((c) => {
        const cq = getClassQuotaStatus(db, p.code, c.name);
        const byCanon = new Map(cq.registered_users.map((ru) => [canonicalEmail(ru.email), ru]));
        return {
          name: c.name,
          max_students: cq.max_students,
          registered_count: cq.registered_count,
          remaining_slots: cq.max_students > 0 || cq.roster.length > 0 ? cq.remaining_slots : null,
          entries: cq.roster.map((entry) => {
            const ru = byCanon.get(canonicalEmail(entry.email));
            return {
              email: entry.email,
              kairos_id: entry.kairos_id,
              registered: Boolean(ru),
              pending: ru?.pending_approval === 1,
              user_name: ru?.name || '',
            };
          }),
        };
      });
      const userByCanon = new Map(q.registered_users.map((ru) => [canonicalEmail(ru.email), ru]));
      return {
        code: p.code,
        name: p.name,
        max_students: q.max_students,
        registered_count: q.registered_count,
        remaining_slots: q.max_students > 0 || q.allowed_emails.length > 0 ? q.remaining_slots : null,
        allowed_emails: q.allowed_emails,
        classes,
        entries: q.allowed_emails.map((em) => {
          const ru = userByCanon.get(canonicalEmail(em));
          return {
            email: em,
            kairos_id: ru?.kairos_id || '',
            registered: Boolean(ru),
            pending: ru?.pending_approval === 1,
            user_name: ru?.name || '',
          };
        }),
      };
    });

  res.json({
    users,
    resets,
    promo_rosters,
    require_manual_approval: db.settings.require_manual_approval === '1',
    signup_open: db.settings.signup_open !== '0',
    signup_code: db.settings.signup_code || '',
    survey_open: db.settings.survey_open !== '0',
    ai_on: db.settings.ai_on !== '0',
    ai_limit: Number(db.settings.ai_limit || 15),
    security_log,
    audit_log,
    year_archives,
    stats: {
      users: users.length,
      posts: db.posts.length,
      messages: db.messages.length,
      groups: db.workgroups.length,
      promotions: db.promotions.length,
      subjects: db.subjects.length,
    },
  });
}

export async function manageAdminUser(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const tid = Number(req.params.id);
  const target = db.users.find((u) => u.id === tid);
  if (!target) {
    res.status(404).json({ error: 'Utilisateur introuvable.' });
    return;
  }
  const action = String(req.body?.action || '');

  if (action === 'staff_validate' && target.role === 'staff') {
    target.staff_ok = target.staff_ok === 1 ? 0 : 1;
    if (target.staff_ok === 1) {
      notifyUser(db, target.id, 'role', 'Ton compte est validé', 'Tu peux maintenant accéder au Guichet ESTM, au Journal et aux Figures.', '/?page=guichet');
    }
  } else if (action === 'staff_reject' && target.role === 'staff' && target.staff_ok === 0) {
    db.users = db.users.filter((u) => u.id !== tid);
  } else if (action === 'student_validate' && target.pending_approval === 1) {
    target.pending_approval = 0;
    notifyUser(
      db,
      target.id,
      'role',
      'Ton compte est validé',
      `Ton accès à l'espace ${promoName(db, target.level)} est maintenant actif.`,
      '/'
    );
    secLog(db, clientIp(req), 'student_validate', `${target.email} (${target.level})`, user.id);
  } else if (action === 'student_reject' && target.pending_approval === 1 && target.role !== 'admin') {
    db.users = db.users.filter((u) => u.id !== tid);
    secLog(db, clientIp(req), 'student_reject', `${target.email} (${target.level})`, user.id);
  } else if (action === 'set_journal_poster' && target.role !== 'admin') {
    target.journal_poster = target.journal_poster === 1 ? 0 : 1;
  } else if (action === 'reset_issue') {
    const code = String(crypto.randomInt(100000, 999999));
    const hash = crypto.createHmac('sha256', sessionSecret(db)).update(`pwd:${tid}:${code}`).digest('hex');
    const now = nowSec();
    db.password_resets = db.password_resets.filter((r) => r.user_id !== tid);
    db.password_resets.push({ user_id: tid, code_hash: hash, code_plain: code, attempts: 0, created_at: now, expires_at: now + 3600 });
    secLog(db, clientIp(req), 'admin_reset_issue', `${target.email}`, user.id);
  } else if (action === 'reset_cancel') {
    db.password_resets = db.password_resets.filter((r) => r.user_id !== tid);
  } else if (action === 'admin_set_email') {
    const newEmail = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
    if (hasGmailPlusAlias(newEmail)) {
      res.status(400).json({ error: 'Les alias Gmail avec « + » ne sont pas autorisés.' });
      return;
    }
    if (!isValidRosterEmail(newEmail)) {
      res.status(400).json({
        error: 'Adresse e-mail invalide.',
      });
      return;
    }
    const newCanon = canonicalEmail(newEmail);
    if (db.users.some((u) => u.id !== tid && canonicalEmail(u.email) === newCanon)) {
      res.status(400).json({ error: 'Cette adresse e-mail est déjà utilisée par un autre compte.' });
      return;
    }
    const oldEmail = target.email;
    target.email = newEmail;
    target.min_session_ts = nowSec();
    db.password_resets = db.password_resets.filter((r) => r.user_id !== tid);
    if (target.id !== user.id) {
      notifyUser(
        db,
        target.id,
        'security',
        'Adresse e-mail mise à jour',
        `Un administrateur a mis à jour ton adresse de connexion vers ${newEmail}.`,
        '/?page=profile'
      );
    }
    secLog(db, clientIp(req), 'admin_email_change', `${oldEmail} -> ${newEmail}`, user.id);
  } else if (action === 'admin_set_kairos') {
    const nextKairos = normalizeKairosId(req.body?.kairos_id);
    if (nextKairos && nextKairos.length < 2) {
      res.status(400).json({ error: 'Identifiant Kairos invalide (2 caractères minimum).' });
      return;
    }
    if (nextKairos && db.users.some((u) => u.id !== tid && normalizeKairosId(u.kairos_id) === nextKairos)) {
      res.status(400).json({ error: 'Cet identifiant Kairos est déjà attribué à un autre compte.' });
      return;
    }
    const oldKairos = target.kairos_id || '';
    target.kairos_id = nextKairos;
    secLog(db, clientIp(req), 'admin_kairos_change', `${target.email}: ${oldKairos || '(vide)'} -> ${nextKairos || '(vide)'}`, user.id);
  } else if (action === 'admin_set_password') {
    const newPw = String(req.body?.password || '');
    const pwErr = validatePassword(newPw);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    target.password_hash = hashPassword(newPw);
    target.min_session_ts = nowSec();
    target.must_change_password = req.body?.force_change === false ? 0 : 1;
    db.password_resets = db.password_resets.filter((r) => r.user_id !== tid);
    if (target.id !== user.id) {
      notifyUser(
        db,
        target.id,
        'security',
        'Mot de passe réinitialisé',
        'Un administrateur a défini un nouveau mot de passe de récupération sur ton compte.',
        '/?page=profile'
      );
    }
    secLog(db, clientIp(req), 'admin_password_reset', `Récupération manuelle pour ${target.email}`, user.id);
  } else if (tid !== user.id) {
    if (action === 'revoke_session') {
      target.min_session_ts = nowSec();
      secLog(db, clientIp(req), 'admin_revoke_session', `Sessions déconnectées pour ${target.email}`, user.id);
    } else if (action === 'suspend' && target.role !== 'admin') {
      const days = Math.max(0, Math.min(365, Number(req.body?.days || 0)));
      target.status = 'suspended';
      target.status_until = days > 0 ? nowSec() + days * 86400 : 0;
      target.status_reason = String(req.body?.reason || '').trim().slice(0, 200);
      target.min_session_ts = nowSec();
      secLog(db, clientIp(req), 'admin_suspend', `${target.email} (${days || 'indéfini'}j)`, user.id);
    } else if (action === 'ban' && target.role !== 'admin') {
      target.status = 'banned';
      target.status_until = 0;
      target.status_reason = String(req.body?.reason || '').trim().slice(0, 200);
      target.min_session_ts = nowSec();
      secLog(db, clientIp(req), 'admin_ban', `${target.email}`, user.id);
    } else if (action === 'restore') {
      target.status = 'active';
      target.status_until = 0;
      target.status_reason = '';
      secLog(db, clientIp(req), 'admin_restore', `${target.email}`, user.id);
    } else if (action === 'set_promo') {
      const promoCode = String(req.body?.promo || req.body?.level || '');
      const reqKlass = String(req.body?.klass || '').trim().toUpperCase().slice(0, 6);
      const p = db.promotions.find((x) => x.code === promoCode);
      if (p) {
        const prevLevel = target.level;
        target.level = p.code;
        target.filiere = p.filiere;
        const validClasses = db.classes.filter((c) => c.promo === p.code).map((c) => c.name);
        if (validClasses.length === 0) {
          target.klass = '';
        } else if (reqKlass && validClasses.includes(reqKlass)) {
          target.klass = reqKlass;
        } else if (!validClasses.includes(target.klass)) {
          target.klass = validClasses[0] || '';
        }
        if (target.role === 'manager' && prevLevel !== p.code) target.role = 'student';
        secLog(db, clientIp(req), 'admin_set_promo', `${target.email} -> ${p.code}`, user.id);
      }
    } else if (action === 'set_class') {
      target.klass = String(req.body?.klass || '').slice(0, 6);
    } else if (action === 'set_manager') {
      target.role = target.role === 'manager' ? 'student' : 'manager';
      if (target.role === 'manager') {
        notifyUser(
          db,
          target.id,
          'role',
          'Nomination modérateur',
          `Tu as été nommé(e) modérateur(trice) de ta promotion (${promoName(db, target.level)}).`,
          '/'
        );
      }
    } else if (action === 'set_role') {
      const nr = String(req.body?.role || '');
      if (nr === 'admin' || nr === 'student') target.role = nr;
    } else if (action === 'del_user' && target.role !== 'admin') {
      secLog(db, clientIp(req), 'admin_del_user', `${target.email}`, user.id);
      db.users = db.users.filter((u) => u.id !== tid);
    }
  }
  await saveDb(db, { strict: true });
  res.json({ ok: true });
}

export async function manageAdminPromos(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const action = String(req.body?.action || 'create');
  if (action === 'create') {
    const level = String(req.body?.level || '');
    const filiere = String(req.body?.filiere || '');
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const classesInput = String(req.body?.classes ?? 'A')
      .split(/[,;&/\s]+/)
      .map((c) => c.trim().toUpperCase().slice(0, 6))
      .filter(Boolean);
    if (!LEVELS[level] || !db.filieres.some((f) => f.code === filiere)) {
      res.status(400).json({ error: 'Niveau ou filière invalide.' });
      return;
    }
    let code = `${level}-${filiere}`;
    let n = 2;
    while (db.promotions.some((p) => p.code === code)) {
      code = `${level}-${filiere}-${n++}`;
    }
    let logoUrl = '';
    if (req.body?.logo) {
      const fRes = validateAndBuildStoredFile(req.body.logo, 'logo', code, user.id, ['image']);
      if (fRes.error || !fRes.file) {
        res.status(400).json({ error: fRes.error || 'Logo invalide.' });
        return;
      }
      db.files.push(fRes.file);
      logoUrl = `/api/files/${fRes.file.id}`;
    }
    const sort = db.promotions.reduce((m, p) => Math.max(m, p.sort), 0) + 1;
    const finalName = name || `${level} ${filiere}${classesInput.length ? ' ' + classesInput.join('&') : ''}`;
    if (!logoUrl) {
      logoUrl = resolveDefaultPromoLogo(level, filiere, finalName, code);
    }
    db.promotions.push({ code, level, filiere, name: finalName, logo: logoUrl, sort });
    classesInput.forEach((cn, idx) => {
      db.classes.push({ id: nextId(db, 'classes'), promo: code, name: cn, sort: idx + 1 });
    });
    db.settings[`announcement_${code}`] = `Bienvenue dans l'espace ${finalName}.`;
  } else if (action === 'update') {
    const code = String(req.body?.code || '');
    const p = db.promotions.find((x) => x.code === code);
    if (!p) {
      res.status(404).json({ error: 'Promotion introuvable.' });
      return;
    }
    if (req.body?.name) p.name = String(req.body.name).trim().slice(0, 80);
    if (typeof req.body?.classes === 'string') {
      const rawClasses: string = req.body.classes;
      const nextClasses: string[] = Array.from(
        new Set<string>(
          rawClasses
            .split(/[,;&/\s]+/)
            .map((c: string) => c.trim().toUpperCase().slice(0, 6))
            .filter(Boolean)
        )
      );
      const prevByName = new Map(
        db.classes.filter((c) => c.promo === code).map((c) => [c.name, c])
      );
      db.classes = db.classes.filter((c) => c.promo !== code);
      nextClasses.forEach((cn: string, idx: number) => {
        const prev = prevByName.get(cn);
        db.classes.push({
          id: prev?.id || nextId(db, 'classes'),
          promo: code,
          name: cn,
          sort: idx + 1,
          max_students: prev?.max_students || 0,
          roster: prev?.roster || [],
        });
      });
      for (const u of db.users) {
        if ((u.role === 'student' || u.role === 'manager') && u.level === code) {
          if (nextClasses.length === 0) {
            u.klass = '';
          } else if (!nextClasses.includes(u.klass)) {
            u.klass = nextClasses[0];
          }
        }
      }
    }
    if (req.body?.logo) {
      const fRes = validateAndBuildStoredFile(req.body.logo, 'logo', code, user.id, ['image']);
      if (fRes.error || !fRes.file) {
        res.status(400).json({ error: fRes.error || 'Logo invalide.' });
        return;
      }
      db.files = db.files.filter((f) => !(f.owner_type === 'logo' && f.owner_id === code));
      db.files.push(fRes.file);
      p.logo = `/api/files/${fRes.file.id}`;
    } else if (!p.logo) {
      p.logo = resolveDefaultPromoLogo(p.level, p.filiere, p.name, p.code);
    }
  } else if (action === 'delete') {
    const code = String(req.body?.code || '');
    if (db.promotions.length <= 1) {
      res.status(400).json({ error: 'Garde au moins une promotion.' });
      return;
    }
    db.promotions = db.promotions.filter((p) => p.code !== code);
    db.classes = db.classes.filter((c) => c.promo !== code);
    db.subjects = db.subjects.filter((s) => s.level !== code);
  } else if (action === 'set_roster') {
    const code = String(req.body?.code || '');
    const p = db.promotions.find((x) => x.code === code);
    if (!p) {
      res.status(404).json({ error: 'Promotion introuvable.' });
      return;
    }
    const promoClasses = db.classes
      .filter((c) => c.promo === code)
      .sort((a, b) => a.sort - b.sort || a.id - b.id);
    if (promoClasses.length === 0) {
      const defaultCls = { id: nextId(db, 'classes'), promo: code, name: 'A', sort: 1, max_students: 0, roster: [] };
      db.classes.push(defaultCls);
      promoClasses.push(defaultCls);
    }
    const requestedKlass = String(req.body?.klass || '').trim().toUpperCase();
    const targetClass =
      promoClasses.find((c) => c.name === requestedKlass) ||
      (!requestedKlass ? promoClasses[0] : undefined);
    if (!targetClass) {
      res.status(404).json({ error: 'Classe introuvable dans cette promotion.' });
      return;
    }

    const validRoster: ClassRosterEntry[] = [];
    const invalidEntries: string[] = [];
    const seenCanon = new Set<string>();
    const seenKairos = new Set<string>();
    let duplicateCount = 0;

    const rawEntries: Array<{ email: string; kairos_id: string; rawLabel: string }> = [];
    if (Array.isArray(req.body?.entries)) {
      for (const item of req.body.entries) {
        const email = String(item?.email || '')
          .replace(/^[<"']+|[>"']+$/g, '')
          .replace(/[\u200B-\u200D\uFEFF\s]+/g, '')
          .toLowerCase();
        const kairos_id = normalizeKairosId(item?.kairos_id);
        if (!email && !kairos_id) continue;
        rawEntries.push({ email, kairos_id, rawLabel: `${kairos_id || '?'} ${email || '?'}` });
      }
    } else {
      const lines = String(req.body?.roster_text || '').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed
          .split(/[\s,;|]+/)
          .map((s) => s.replace(/^[<"']+|[>"']+$/g, '').replace(/[\u200B-\u200D\uFEFF]+/g, '').trim())
          .filter(Boolean);
        const emailIdx = parts.findIndex((tok) => tok.includes('@'));
        const emailTok = emailIdx >= 0 ? parts[emailIdx] : '';
        const otherToks = parts.filter((_, idx) => idx !== emailIdx && !/^\d+\.$/.test(parts[idx]));
        const kairosTok = otherToks.length === 1 ? otherToks[0] : '';
        rawEntries.push({
          email: emailTok.toLowerCase(),
          kairos_id: normalizeKairosId(kairosTok),
          rawLabel: trimmed.slice(0, 80),
        });
      }
    }

    for (const item of rawEntries) {
      if (!isValidRosterEmail(item.email) || item.kairos_id.length < 2) {
        invalidEntries.push(item.rawLabel);
        continue;
      }
      const canon = canonicalEmail(item.email);
      if (seenCanon.has(canon) || seenKairos.has(item.kairos_id)) {
        duplicateCount += 1;
        continue;
      }
      seenCanon.add(canon);
      seenKairos.add(item.kairos_id);
      validRoster.push({ email: item.email, kairos_id: item.kairos_id });
    }

    // One Kairos ID + one e-mail identifies one student: class size equals unique roster count.
    const maxStudents = validRoster.length;
    targetClass.max_students = maxStudents;
    targetClass.roster = validRoster;

    // Sync kairos_id onto already-registered students of this class matching by email
    const rosterByCanon = new Map(validRoster.map((e) => [canonicalEmail(e.email), e.kairos_id]));
    for (const u of db.users) {
      if (
        (u.role === 'student' || u.role === 'manager') &&
        u.level === p.code &&
        (promoClasses.length <= 1 || u.klass === targetClass.name)
      ) {
        const matchedKairos = rosterByCanon.get(canonicalEmail(u.email));
        if (matchedKairos) {
          u.kairos_id = matchedKairos;
        }
      }
    }

    secLog(
      db,
      clientIp(req),
      'class_roster',
      `${p.code} Cl.${targetClass.name}: effectif=${maxStudents}, etudiants=${validRoster.length}`,
      user.id
    );
    await saveDb(db, { strict: true });
    const cq = getClassQuotaStatus(db, p.code, targetClass.name);
    res.json({
      ok: true,
      klass: targetClass.name,
      saved_count: validRoster.length,
      invalid_entries: invalidEntries.slice(0, 10),
      duplicate_count: duplicateCount,
      max_students: cq.max_students,
      registered_count: cq.registered_count,
      remaining_slots: cq.max_students > 0 || cq.roster.length > 0 ? cq.remaining_slots : null,
    });
    return;
  }
  await saveDb(db, { strict: true });
  res.json({ ok: true });
}

export async function manageAdminSubjects(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const action = String(req.body?.action || 'create');
  if (action === 'create') {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const description = String(req.body?.description || '').trim().slice(0, 240);
    const semester = normalizeSubjectSemester(req.body?.semester);
    const hue = Math.max(0, Math.min(7, Number(req.body?.hue || 0)));
    if (name.length < 2) {
      res.status(400).json({ error: 'Nom requis (2 caractères min.).' });
      return;
    }
    if (db.subjects.some((x) => x.level === space && x.name.trim().toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: 'Cette matière existe déjà dans cet espace.' });
      return;
    }
    const sort = db.subjects.reduce((m, s) => Math.max(m, s.sort), 0) + 1;
    db.subjects.push({ id: nextId(db, 'subjects'), name, description, hue, sort, level: space, semester });
  } else if (action === 'update') {
    const id = Number(req.body?.id);
    const s = db.subjects.find((x) => x.id === id);
    if (!s) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }
    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name).trim().slice(0, 80);
      if (nextName.length < 2) {
        res.status(400).json({ error: 'Nom requis (2 caractères min.).' });
        return;
      }
      if (db.subjects.some((x) => x.id !== id && x.level === s.level && x.name.trim().toLowerCase() === nextName.toLowerCase())) {
        res.status(400).json({ error: 'Une autre matière porte déjà ce nom.' });
        return;
      }
      s.name = nextName;
    }
    if (typeof req.body?.description === 'string') s.description = req.body.description.trim().slice(0, 240);
    if (req.body?.semester !== undefined) s.semester = normalizeSubjectSemester(req.body.semester);
    if (req.body?.hue !== undefined) s.hue = Math.max(0, Math.min(7, Number(req.body.hue)));
  } else if (action === 'delete') {
    const id = Number(req.body?.id);
    db.subjects = db.subjects.filter((s) => s.id !== id);
    db.user_subjects = db.user_subjects.filter((us) => us.subject_id !== id);
    for (const p of db.posts) {
      if (p.subject_id === id) p.subject_id = null;
    }
    for (const g of db.workgroups) {
      if (g.subject_id === id) g.subject_id = null;
    }
  } else {
    res.status(400).json({ error: 'Action invalide.' });
    return;
  }
  await saveDb(db, { strict: true });
  res.json({ ok: true });
}

export async function managePromoSubjects(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const isManager = user.role === 'manager' && user.status === 'active';
  const isAdmin = user.role === 'admin';
  if (!isManager && !isAdmin) {
    res.status(403).json({ error: 'Réservé au délégué de promotion ou à l’administrateur.' });
    return;
  }

  const targetPromo = isManager ? user.level : space !== 'ADM' ? space : String(req.body?.promo || '').trim();
  if (!targetPromo || !db.promotions.some((p) => p.code === targetPromo)) {
    res.status(400).json({ error: 'Promotion introuvable.' });
    return;
  }
  if (isManager && req.body?.promo && String(req.body.promo).trim() !== user.level) {
    res.status(403).json({ error: 'Tu peux gérer uniquement les matières de ta propre promotion.' });
    return;
  }

  const action = String(req.body?.action || 'create');
  if (action === 'create') {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const description = String(req.body?.description || '').trim().slice(0, 240);
    const semester = normalizeSubjectSemester(req.body?.semester);
    const hue = Math.max(0, Math.min(7, Number(req.body?.hue ?? 0)));
    if (name.length < 2) {
      res.status(400).json({ error: 'Indique le nom de la matière (2 caractères min.).' });
      return;
    }
    if (db.subjects.some((s) => s.level === targetPromo && s.name.trim().toLowerCase() === name.toLowerCase())) {
      res.status(400).json({ error: 'Cette matière existe déjà dans cette promotion.' });
      return;
    }
    const sort = db.subjects.reduce((m, s) => Math.max(m, s.sort), 0) + 1;
    const subject = {
      id: nextId(db, 'subjects'),
      name,
      description,
      hue: Number.isFinite(hue) ? Math.trunc(hue) : 0,
      sort,
      level: targetPromo,
      semester,
    };
    db.subjects.push(subject);
    auditLog(db, user, 'promo_subject_add', `${name}${semester ? ` (${semester})` : ''}`, targetPromo);
    await saveDb(db, { strict: true });
    res.json({ ok: true, subject });
    return;
  }

  if (action === 'update') {
    const id = Number(req.body?.id);
    const s = db.subjects.find((x) => x.id === id);
    if (!s || s.level !== targetPromo) {
      res.status(404).json({ error: 'Matière introuvable dans cette promotion.' });
      return;
    }
    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name).trim().slice(0, 80);
      if (nextName.length < 2) {
        res.status(400).json({ error: 'Indique le nom de la matière (2 caractères min.).' });
        return;
      }
      if (db.subjects.some((x) => x.id !== id && x.level === targetPromo && x.name.trim().toLowerCase() === nextName.toLowerCase())) {
        res.status(400).json({ error: 'Une autre matière de la promotion porte déjà ce nom.' });
        return;
      }
      s.name = nextName;
    }
    if (typeof req.body?.description === 'string') {
      s.description = req.body.description.trim().slice(0, 240);
    }
    if (req.body?.semester !== undefined) {
      s.semester = normalizeSubjectSemester(req.body.semester);
    }
    if (req.body?.hue !== undefined) {
      const hue = Math.max(0, Math.min(7, Number(req.body.hue)));
      if (Number.isFinite(hue)) s.hue = Math.trunc(hue);
    }
    auditLog(db, user, 'promo_subject_edit', `${s.name}${s.semester ? ` (${s.semester})` : ''}`, targetPromo);
    await saveDb(db, { strict: true });
    res.json({ ok: true, subject: s });
    return;
  }

  if (action === 'delete') {
    const id = Number(req.body?.id);
    const s = db.subjects.find((x) => x.id === id);
    if (!s || s.level !== targetPromo) {
      res.status(404).json({ error: 'Matière introuvable dans cette promotion.' });
      return;
    }
    db.subjects = db.subjects.filter((x) => x.id !== id);
    db.user_subjects = db.user_subjects.filter((us) => us.subject_id !== id);
    for (const p of db.posts) {
      if (p.subject_id === id) p.subject_id = null;
    }
    for (const g of db.workgroups) {
      if (g.subject_id === id) g.subject_id = null;
    }
    auditLog(db, user, 'promo_subject_remove', `${s.name}${s.semester ? ` (${s.semester})` : ''}`, targetPromo);
    await saveDb(db, { strict: true });
    res.json({ ok: true });
    return;
  }

  res.status(400).json({ error: 'Action invalide.' });
}

export async function manageAdminFilieres(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const action = String(req.body?.action || 'create');
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
  const name = String(req.body?.name || '').trim().slice(0, 100);
  if (action === 'create') {
    if (!code || !name || db.filieres.some((f) => f.code === code)) {
      res.status(400).json({ error: 'Code et nom uniques requis.' });
      return;
    }
    db.filieres.push({ code, name, sort: db.filieres.length + 1 });
  } else if (action === 'delete') {
    if (db.promotions.some((p) => p.filiere === code)) {
      res.status(400).json({ error: 'Des promotions utilisent encore cette filière.' });
      return;
    }
    db.filieres = db.filieres.filter((f) => f.code !== code);
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateAdminSettings(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (typeof req.body?.announcement === 'string') {
    db.settings[`announcement_${space}`] = req.body.announcement.trim().slice(0, 1000);
  }
  if (req.body?.signup_open !== undefined) {
    db.settings.signup_open = req.body.signup_open ? '1' : '0';
  }
  if (typeof req.body?.signup_code === 'string') {
    db.settings.signup_code = req.body.signup_code.trim().slice(0, 40);
  }
  if (req.body?.ai_on !== undefined) {
    db.settings.ai_on = req.body.ai_on ? '1' : '0';
  }
  if (req.body?.ai_limit !== undefined) {
    db.settings.ai_limit = String(Math.max(1, Math.min(200, Number(req.body.ai_limit || 15))));
  }
  if (req.body?.require_manual_approval !== undefined) {
    db.settings.require_manual_approval = req.body.require_manual_approval ? '1' : '0';
  }
  if (req.body?.survey_open !== undefined) {
    db.settings.survey_open = req.body.survey_open ? '1' : '0';
  }
  secLog(db, clientIp(req), 'admin_settings', `Espace ${space}`, user.id);
  await saveDb(db, { strict: true });
  res.json({ ok: true });
}

export async function manageAdminSecurity(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (!verifyPassword(String(req.body?.password || ''), user.password_hash)) {
    res.status(403).json({ error: 'Mot de passe incorrect.' });
    return;
  }
  const action = String(req.body?.action || '');
  if (action === 'logout_all') {
    db.settings.session_epoch = String(nowSec());
    secLog(db, clientIp(req), 'logout_all', "par l'administrateur", user.id);
    await saveDb(db);
    res.json({ ok: true, message: 'Tout le monde devra se reconnecter.' });
    return;
  }
  if (action === 'log_clear') {
    const n = db.security_log.length;
    db.security_log = [];
    secLog(db, clientIp(req), 'log_clear', `${n} événement(s) effacé(s)`, user.id);
    await saveDb(db);
    res.json({ ok: true, message: 'Journal de sécurité vidé.' });
    return;
  }
  res.status(400).json({ error: 'Action inconnue.' });
}

export async function backupAdminDb(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (!verifyPassword(String(req.body?.password || ''), user.password_hash)) {
    res.status(403).json({ error: 'Mot de passe incorrect.' });
    return;
  }
  secLog(db, clientIp(req), 'backup', 'sauvegarde téléchargée', user.id);
  await saveDb(db);
  const { session_secret: _sec, ...safeSettings } = db.settings;
  res.json({
    backup: {
      ...db,
      email_verifications: [],
      login_attempts: [],
      settings: safeSettings,
    },
  });
}

export async function restoreAdminDb(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (!verifyPassword(String(req.body?.password || ''), user.password_hash)) {
    res.status(403).json({ error: 'Mot de passe incorrect.' });
    return;
  }

  try {
    let normalized;
    let sourceLabel = 'JSON';
    const sqliteB64 = typeof req.body?.sqlite_base64 === 'string' ? req.body.sqlite_base64 : '';
    const gzipB64 = typeof req.body?.backup_gzip_base64 === 'string' ? req.body.backup_gzip_base64 : '';
    if (sqliteB64) {
      const buf = decodeBase64Upload(sqliteB64);
      if (!buf) {
        res.status(400).json({ error: 'Fichier SQLite invalide ou trop volumineux (18 Mo max).' });
        return;
      }
      normalized = await parseSqliteBackupToDbState(buf);
      sourceLabel = 'SQLite';
    } else if (gzipB64) {
      normalized = decodeGzipBackupCandidate(gzipB64);
      sourceLabel = 'SQLite/JSON';
    } else {
      normalized = validateJsonBackupCandidate(req.body?.backup);
    }

    if (
      db.settings.session_secret &&
      normalized.users.some((u) => u.id === user.id && u.password_hash === user.password_hash)
    ) {
      normalized.settings.session_secret = db.settings.session_secret;
    }

    secLog(normalized, clientIp(req), 'restore', `Sauvegarde ${sourceLabel} restaurée (${normalized.users.length} comptes)`, user.id);
    replaceDbCache(normalized);
    await saveDb(normalized);
    res.json({ ok: true, users_count: normalized.users.length });
  } catch (ex) {
    res.status(400).json({ error: (ex as Error).message || 'Fichier de sauvegarde invalide.' });
  }
}

export async function closeAcademicYear(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (!verifyPassword(String(req.body?.password || ''), user.password_hash) || String(req.body?.word || '').trim().toUpperCase() !== 'ARCHIVER') {
    res.status(403).json({ error: 'Confirmation incorrecte : tape ARCHIVER et ton mot de passe.' });
    return;
  }
  const nextYear = String(req.body?.next_year || '').trim().slice(0, 20);
  const plan = (req.body?.plan || {}) as Record<string, { to: string; rep: number[] }>;
  if (!nextYear) {
    res.status(400).json({ error: 'Année suivante requise.' });
    return;
  }
  const curYear = db.settings.academic_year || '2025-2026';
  const aid = nextId(db, 'year_archives');
  const now = nowSec();
  let nPass = 0;
  let nRep = 0;
  let nGrad = 0;

  const moves: Array<{ stu: DbUser; outcome: 'pass' | 'rep' | 'grad'; toCode: string; fromCode: string; fromName: string }> = [];
  for (const [code, cfg] of Object.entries(plan)) {
    const fromP = db.promotions.find((p) => p.code === code);
    if (!fromP) continue;
    const students = db.users.filter(
      (u) => u.level === code && (u.role === 'student' || u.role === 'manager' || u.role === 'admin') && (u.status === 'active' || u.status === 'suspended')
    );
    for (const stu of students) {
      const isRep = Array.isArray(cfg.rep) && cfg.rep.includes(stu.id);
      let outcome: 'pass' | 'rep' | 'grad' = 'rep';
      let toCode = code;
      if (!isRep && cfg.to === '@grad') {
        outcome = 'grad';
        toCode = '';
      } else if (!isRep && cfg.to !== '@stay' && cfg.to !== code && db.promotions.some((p) => p.code === cfg.to)) {
        outcome = 'pass';
        toCode = cfg.to;
      }
      moves.push({ stu, outcome, toCode, fromCode: code, fromName: fromP.name });
    }
  }

  for (const m of moves) {
    const toP = m.toCode ? db.promotions.find((p) => p.code === m.toCode) : null;
    db.year_students.push({
      id: nextId(db, 'year_students'),
      archive_id: aid,
      user_id: m.stu.id,
      name: m.stu.name,
      email: m.stu.email,
      from_promo: m.fromCode,
      from_name: m.fromName,
      from_class: m.stu.klass,
      outcome: m.outcome,
      to_promo: m.toCode,
      to_name: toP?.name || '',
      from_role: m.stu.role,
      from_status: m.stu.status,
    });
    const first = m.stu.name.split(' ')[0];
    if (m.outcome === 'pass' && toP) {
      const promoClasses = db.classes.filter((c) => c.promo === toP.code).map((c) => c.name);
      m.stu.level = toP.code;
      m.stu.filiere = toP.filiere;
      m.stu.klass = promoClasses.includes(m.stu.klass) ? m.stu.klass : promoClasses[0] || '';
      if (m.stu.role === 'manager') m.stu.role = 'student';
      nPass++;
      notifyUser(db, m.stu.id, 'year', `Félicitations ${first} !`, `Tu passes en ${toP.name}. Bonne année ${nextYear} !`, '/');
    } else if (m.outcome === 'grad') {
      if (m.stu.role !== 'admin') {
        m.stu.status = 'graduated';
        m.stu.status_reason = `Cursus terminé (${curYear})`;
      }
      nGrad++;
      notifyUser(db, m.stu.id, 'year', `Félicitations ${first}, diplômé(e) !`, "Tu as terminé ton cursus à l'ESTM.", '/');
    } else {
      nRep++;
      notifyUser(db, m.stu.id, 'year', `Courage ${first} !`, `Tu restes en ${m.fromName} pour l'année ${nextYear}.`, '/');
    }
  }

  db.year_archives.push({ id: aid, year: curYear, next_year: nextYear, closed_at: now, admin_id: user.id, n_pass: nPass, n_rep: nRep, n_grad: nGrad });
  db.settings.academic_year = nextYear;
  secLog(db, clientIp(req), 'year_closed', `${curYear} > ${nextYear}`, user.id);
  await saveDb(db);
  res.json({ ok: true, id: aid });
}

export async function undoAcademicYear(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  if (!verifyPassword(String(req.body?.password || ''), user.password_hash)) {
    res.status(403).json({ error: 'Mot de passe incorrect.' });
    return;
  }
  const latest = [...db.year_archives].sort((a, b) => b.id - a.id)[0];
  if (!latest) {
    res.status(404).json({ error: 'Aucune archive.' });
    return;
  }
  const rows = db.year_students.filter((s) => s.archive_id === latest.id);
  for (const r of rows) {
    const stu = db.users.find((u) => u.id === r.user_id);
    if (stu) {
      const fp = db.promotions.find((p) => p.code === r.from_promo);
      stu.level = r.from_promo;
      stu.filiere = fp?.filiere || '';
      stu.klass = r.from_class;
      stu.role = r.from_role;
      stu.status = r.from_status;
      if (r.outcome === 'grad') stu.status_reason = '';
    }
    db.notifications = db.notifications.filter((n) => !(n.user_id === r.user_id && n.kind === 'year' && n.created_at >= latest.closed_at - 5));
  }
  db.settings.academic_year = latest.year;
  db.year_students = db.year_students.filter((s) => s.archive_id !== latest.id);
  db.year_archives = db.year_archives.filter((a) => a.id !== latest.id);
  secLog(db, clientIp(req), 'year_undone', `${latest.year} restaurée`, user.id);
  await saveDb(db);
  res.json({ ok: true });
}
