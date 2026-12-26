import crypto from 'crypto';
import type { Request, Response } from 'express';
import {
  canonicalEmail,
  DESKS,
  type DeskType,
  nextId,
  normalizeKairosId,
  sanitizeUser,
  saveDb,
  verifyPassword,
} from '../models/databaseModel.ts';
import {
  AssistantServiceError,
  deskStaffIds,
  generateAssistantReply,
  getStudentRank,
  isStaffOk,
  notifyEveryone,
  notifyMerge,
  notifyUser,
  nowSec,
  promoName,
  secLog,
  validateAndBuildStoredFile,
} from '../models/domainModel.ts';
import { clientIp, requireAuth } from '../middleware/authMiddleware.ts';

// ---------------- GUICHET ESTM ----------------
export async function getGuichet(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const isAdmin = user.role === 'admin';
  const isStaff = isStaffOk(user);
  const staffSide = isAdmin || isStaff;
  const myDesk = isStaff ? (user.staff_role as DeskType) : '';

  const hiddenIds = new Set(db.guichet_hidden.filter((h) => h.user_id === user.id).map((h) => h.thread_id));
  const userMap = new Map(db.users.map((u) => [u.id, u]));

  const visibleThreads = db.guichet_threads
    .filter((t) => {
      if (isAdmin) return true;
      if (hiddenIds.has(t.id)) return false;
      if (t.user_id === user.id) return true;
      if (myDesk && t.desk === myDesk) {
        return db.guichet_msgs.some((m) => m.thread_id === t.id && m.cancelled_at === 0);
      }
      return false;
    })
    .sort((a, b) => {
      if (staffSide && a.last_from !== b.last_from) return a.last_from === 'student' ? -1 : 1;
      return b.updated_at - a.updated_at;
    })
    .map((t) => {
      const stu = userMap.get(t.user_id);
      const msgs = db.guichet_msgs
        .filter((m) => m.thread_id === t.id && !(m.cancelled_at > 0 && !isAdmin && m.user_id !== user.id))
        .sort((a, b) => a.id - b.id)
        .map((m) => ({
          ...m,
          author_name: userMap.get(m.user_id)?.name || 'Membre',
        }));
      return {
        ...t,
        student_name: stu?.name || 'Étudiant',
        student_level: stu?.level || '',
        student_klass: stu?.klass || '',
        messages: msgs,
      };
    });

  const faqs = db.guichet_faq
    .filter((f) => isAdmin || f.deleted_at === 0)
    .sort((a, b) => b.created_at - a.created_at)
    .map((f) => ({
      ...f,
      author_name: userMap.get(f.author_id)?.name || 'Responsable',
      deleted_by_name: f.deleted_by ? userMap.get(f.deleted_by)?.name || 'Responsable' : undefined,
      history: isAdmin
        ? db.faq_history
            .filter((h) => h.faq_id === f.id)
            .sort((a, b) => b.id - a.id)
            .map((h) => ({
              question: h.question,
              answer: h.answer,
              by_name: userMap.get(h.by_id)?.name || 'Responsable',
              at: h.at,
            }))
        : undefined,
    }));

  res.json({ threads: visibleThreads, faqs });
}

export async function createGuichetThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role === 'admin' || isStaffOk(user)) {
    res.status(403).json({ error: 'Réservé aux étudiants.' });
    return;
  }
  const desk = String(req.body?.desk || '') as DeskType;
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 3000);
  if (!DESKS[desk] || subject.length < 3 || body.length < 2) {
    res.status(400).json({ error: 'Choisis un guichet, donne un objet et écris ton message.' });
    return;
  }
  const now = nowSec();
  const tid = nextId(db, 'guichet_threads');
  db.guichet_threads.push({
    id: tid,
    user_id: user.id,
    desk,
    subject,
    status: 'open',
    last_from: 'student',
    created_at: now,
    updated_at: now,
  });
  db.guichet_msgs.push({
    id: nextId(db, 'guichet_msgs'),
    thread_id: tid,
    user_id: user.id,
    from_staff: 0,
    body,
    created_at: now,
    edited_at: 0,
    cancelled_at: 0,
  });
  const staffIds = deskStaffIds(db, desk);
  const targetIds =
    staffIds.length > 0
      ? staffIds
      : db.users.filter((u) => u.role === 'admin' && u.status === 'active').map((u) => u.id);
  if (targetIds.length) {
    const first = user.name.split(' ')[0];
    notifyMerge(db, targetIds, 'guichet', `/?page=guichet&t=${tid}`, () => [
      `Nouvelle demande · ${DESKS[desk]}`,
      `${first} : ${subject}`,
    ]);
  }
  await saveDb(db);
  res.json({ ok: true, id: tid });
}

export async function replyGuichetThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = db.guichet_threads.find((x) => x.id === tid);
  const isAdmin = user.role === 'admin';
  const isStaff = isStaffOk(user);
  const staffSide = isAdmin || isStaff;
  if (!t || (!isAdmin && t.user_id !== user.id && !(isStaff && user.staff_role === t.desk))) {
    res.status(404).json({ error: 'Discussion introuvable.' });
    return;
  }
  const body = String(req.body?.body || '').trim().slice(0, 3000);
  if (!body) {
    res.status(400).json({ error: 'Écris un message.' });
    return;
  }
  const now = nowSec();
  db.guichet_msgs.push({
    id: nextId(db, 'guichet_msgs'),
    thread_id: tid,
    user_id: user.id,
    from_staff: staffSide ? 1 : 0,
    body,
    created_at: now,
    edited_at: 0,
    cancelled_at: 0,
  });
  if (staffSide && t.status === 'open') t.status = 'progress';
  else if (!staffSide && t.status === 'done') t.status = 'open';
  t.last_from = staffSide ? 'staff' : 'student';
  t.updated_at = now;
  db.guichet_hidden = db.guichet_hidden.filter((h) => !(h.thread_id === tid && h.user_id !== user.id));

  if (staffSide) {
    notifyMerge(db, [t.user_id], 'guichet', `/?page=guichet&t=${tid}`, (n) => [
      n === 1 ? `Réponse du guichet ${DESKS[t.desk]}` : `${n} réponses du guichet ${DESKS[t.desk]}`,
      t.subject,
    ]);
  } else {
    const ids = deskStaffIds(db, t.desk);
    const targetIds =
      ids.length > 0 ? ids : db.users.filter((u) => u.role === 'admin' && u.status === 'active').map((u) => u.id);
    const first = user.name.split(' ')[0];
    if (targetIds.length) {
      notifyMerge(db, targetIds, 'guichet', `/?page=guichet&t=${tid}`, (n) => [
        n === 1 ? `Nouveau message · ${DESKS[t.desk]}` : `${n} nouveaux messages · ${DESKS[t.desk]}`,
        `${first} : ${t.subject}`,
      ]);
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateGuichetThreadStatus(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = db.guichet_threads.find((x) => x.id === tid);
  const isAdmin = user.role === 'admin';
  const isStaff = isStaffOk(user);
  if (!t || (!isAdmin && t.user_id !== user.id && !(isStaff && user.staff_role === t.desk))) {
    res.status(404).json({ error: 'Discussion introuvable.' });
    return;
  }
  const status = String(req.body?.status || '') as 'open' | 'progress' | 'done';
  if (!['open', 'progress', 'done'].includes(status)) {
    res.status(400).json({ error: 'Statut invalide.' });
    return;
  }
  if (!isAdmin && !isStaff && status === 'progress') {
    res.status(403).json({ error: 'Action réservée au responsable.' });
    return;
  }
  t.status = status;
  t.updated_at = nowSec();
  if ((isAdmin || isStaff) && t.user_id !== user.id && (status === 'progress' || status === 'done')) {
    notifyUser(
      db,
      t.user_id,
      'guichet',
      status === 'done' ? `Guichet ${DESKS[t.desk]} · Demande clôturée` : `Guichet ${DESKS[t.desk]} · Prise en charge`,
      t.subject,
      `/?page=guichet&t=${t.id}`
    );
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateGuichetThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = db.guichet_threads.find((x) => x.id === tid);
  if (!t || t.user_id !== user.id) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 3000);
  const firstMsg = db.guichet_msgs.find((m) => m.thread_id === tid && m.from_staff === 0 && m.cancelled_at === 0);
  if (subject.length < 3 || body.length < 2 || !firstMsg) {
    res.status(400).json({ error: 'Objet et message requis.' });
    return;
  }
  t.subject = subject;
  firstMsg.body = body;
  firstMsg.edited_at = nowSec();
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteGuichetThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = db.guichet_threads.find((x) => x.id === tid);
  if (!t) {
    res.status(404).json({ error: 'Introuvable.' });
    return;
  }
  if (user.role === 'admin' && req.query.all === '1') {
    db.guichet_threads = db.guichet_threads.filter((x) => x.id !== tid);
    db.guichet_msgs = db.guichet_msgs.filter((m) => m.thread_id !== tid);
    db.guichet_hidden = db.guichet_hidden.filter((h) => h.thread_id !== tid);
  } else if (t.user_id === user.id || (isStaffOk(user) && user.staff_role === t.desk)) {
    if (!db.guichet_hidden.some((h) => h.thread_id === tid && h.user_id === user.id)) {
      db.guichet_hidden.push({ thread_id: tid, user_id: user.id });
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function cancelGuichetMsg(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const mid = Number(req.params.id);
  const m = db.guichet_msgs.find((x) => x.id === mid && x.user_id === user.id && x.cancelled_at === 0);
  if (!m) {
    res.status(404).json({ error: 'Message introuvable.' });
    return;
  }
  m.cancelled_at = nowSec();
  const t = db.guichet_threads.find((x) => x.id === m.thread_id);
  if (t) {
    const remaining = db.guichet_msgs.filter((x) => x.thread_id === t.id && x.cancelled_at === 0);
    const last = remaining[remaining.length - 1];
    t.last_from = !last || last.from_staff === 1 ? 'staff' : 'student';
    if (user.role !== 'admin') {
      for (const ad of db.users.filter((u) => u.role === 'admin' && u.status === 'active')) {
        notifyUser(db, ad.id, 'guichet', 'Message annulé', `${user.name} a annulé un message (« ${t.subject} »).`, `/?page=guichet&t=${t.id}`);
      }
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function purgeGuichetMsg(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Réservé à l’administrateur.' });
    return;
  }
  const mid = Number(req.params.id);
  const m = db.guichet_msgs.find((x) => x.id === mid && x.cancelled_at > 0);
  if (m) {
    db.guichet_msgs = db.guichet_msgs.filter((x) => x.id !== mid);
    const left = db.guichet_msgs.some((x) => x.thread_id === m.thread_id);
    if (!left) {
      db.guichet_threads = db.guichet_threads.filter((t) => t.id !== m.thread_id);
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function createGuichetFaq(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const isAdmin = user.role === 'admin';
  const isStaff = isStaffOk(user);
  if (!isAdmin && !isStaff) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const desk = (isAdmin ? req.body?.desk : user.staff_role) as DeskType;
  const question = String(req.body?.question || '').trim().slice(0, 160);
  const answer = String(req.body?.answer || '').trim().slice(0, 3000);
  if (!DESKS[desk] || question.length < 3 || answer.length < 2) {
    res.status(400).json({ error: 'Écris la question et sa réponse.' });
    return;
  }
  db.guichet_faq.push({
    id: nextId(db, 'guichet_faq'),
    desk,
    question,
    answer,
    author_id: user.id,
    created_at: nowSec(),
    edited_at: 0,
    deleted_at: 0,
    deleted_by: 0,
  });
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateGuichetFaq(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const fid = Number(req.params.id);
  const fq = db.guichet_faq.find((f) => f.id === fid && f.deleted_at === 0);
  if (!fq || (user.role !== 'admin' && fq.author_id !== user.id)) {
    res.status(403).json({ error: 'Seul l’auteur ou l’administrateur peut modifier.' });
    return;
  }
  const question = String(req.body?.question || '').trim().slice(0, 160);
  const answer = String(req.body?.answer || '').trim().slice(0, 3000);
  if (question.length < 3 || answer.length < 2) {
    res.status(400).json({ error: 'Question et réponse requises.' });
    return;
  }
  db.faq_history.push({
    id: nextId(db, 'faq_history'),
    faq_id: fq.id,
    question: fq.question,
    answer: fq.answer,
    by_id: user.id,
    at: nowSec(),
  });
  fq.question = question;
  fq.answer = answer;
  fq.edited_at = nowSec();
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteGuichetFaq(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const fid = Number(req.params.id);
  const fq = db.guichet_faq.find((f) => f.id === fid);
  if (!fq) {
    res.status(404).json({ error: 'Introuvable.' });
    return;
  }
  if (req.query.action === 'restore' && user.role === 'admin') {
    fq.deleted_at = 0;
    fq.deleted_by = 0;
  } else if (req.query.action === 'purge' && user.role === 'admin') {
    db.faq_history = db.faq_history.filter((h) => h.faq_id !== fid);
    db.guichet_faq = db.guichet_faq.filter((f) => f.id !== fid);
  } else if (user.role === 'admin' || fq.author_id === user.id) {
    fq.deleted_at = nowSec();
    fq.deleted_by = user.id;
  } else {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- JOURNAL ESTM ----------------
export async function listJournal(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db } = ctx;
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const items = [...db.journal_posts]
    .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
    .slice(0, 60)
    .map((p) => ({
      ...p,
      author_name: p.author_id ? userMap.get(p.author_id)?.name || 'Rédaction ESTM' : 'Administration ESTM',
      files: db.files
        .filter((f) => f.owner_type === 'journal' && Number(f.owner_id) === p.id)
        .map(({ data_base64: _, ...rest }) => rest),
    }));
  res.json({ items });
}

export async function createJournal(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const canPost = user.role === 'admin' || isStaffOk(user) || (user.journal_poster === 1 && user.status === 'active');
  if (!canPost) {
    res.status(403).json({ error: 'Non autorisé à publier dans le Journal ESTM.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const category = (['annonce', 'actualite', 'associative', 'estudiantine'].includes(req.body?.category)
    ? req.body.category
    : 'actualite') as 'annonce' | 'actualite' | 'associative' | 'estudiantine';
  const body = String(req.body?.body || '').trim().slice(0, 5000);
  const uploads = Array.isArray(req.body?.files) ? req.body.files.slice(0, 3) : [];
  if (!title) {
    res.status(400).json({ error: 'Donne un titre à la publication.' });
    return;
  }
  if (!body && uploads.length === 0) {
    res.status(400).json({ error: 'Écris un texte ou ajoute une photo/vidéo.' });
    return;
  }
  const pid = nextId(db, 'journal_posts');
  const builtFiles = [];
  for (const u of uploads) {
    const r = validateAndBuildStoredFile(u, 'journal', pid, user.id, ['image', 'video']);
    if (r.error) {
      res.status(400).json({ error: r.error });
      return;
    }
    if (r.file) builtFiles.push(r.file);
  }
  db.journal_posts.push({ id: pid, title, category, body, created_at: nowSec(), author_id: user.id });
  db.files.push(...builtFiles);
  notifyEveryone(db, user.id, 'journal', `Journal : ${title}`, body || 'Nouvelle publication dans le Journal ESTM.', '/?page=journal');
  await saveDb(db);
  res.json({ ok: true, id: pid });
}

export async function deleteJournal(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const pid = Number(req.params.id);
  const p = db.journal_posts.find((x) => x.id === pid);
  if (!p || (user.role !== 'admin' && p.author_id !== user.id)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.journal_posts = db.journal_posts.filter((x) => x.id !== pid);
  db.files = db.files.filter((f) => !(f.owner_type === 'journal' && Number(f.owner_id) === pid));
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- FIGURES ESTM ----------------
export async function listFigures(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db } = ctx;
  const items = [...db.figures]
    .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
    .map((fig) => {
      const photo = db.files.find((f) => f.owner_type === 'figure' && Number(f.owner_id) === fig.id);
      return { ...fig, photo_id: photo ? photo.id : null };
    });
  res.json({ items });
}

export async function createFigure(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const role = String(req.body?.role || '').trim().slice(0, 100);
  const category = (['prof', 'admin', 'alumni'].includes(req.body?.category) ? req.body.category : 'prof') as 'prof' | 'admin' | 'alumni';
  const quote = String(req.body?.quote || '').trim().slice(0, 400);
  const fileInput = req.body?.photo;
  if (!name || !fileInput) {
    res.status(400).json({ error: 'Nom et photo requis.' });
    return;
  }
  const fid = nextId(db, 'figures');
  const r = validateAndBuildStoredFile(fileInput, 'figure', fid, user.id, ['image']);
  if (r.error || !r.file) {
    res.status(400).json({ error: r.error || 'Photo invalide.' });
    return;
  }
  db.figures.push({ id: fid, name, role, category, quote, created_at: nowSec(), author_id: user.id });
  db.files.push(r.file);
  notifyEveryone(db, user.id, 'figure', `Figures ESTM : ${name}`, `${role ? `${role}. ` : ''}Nouvelle figure publiée.`, '/?page=figures');
  await saveDb(db);
  res.json({ ok: true, id: fid });
}

export async function deleteFigure(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const fid = Number(req.params.id);
  const fig = db.figures.find((x) => x.id === fid);
  if (!fig || (user.role !== 'admin' && fig.author_id !== user.id)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.figures = db.figures.filter((x) => x.id !== fid);
  db.files = db.files.filter((f) => !(f.owner_type === 'figure' && Number(f.owner_id) === fid));
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- VOTE NUMÉRIQUE ----------------
export async function getVote(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const isSupervisor =
    user.role === 'admin' ||
    (isStaffOk(user) && (user.staff_role === 'accueil' || user.staff_role === 'communication'));
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0] || null;
  if (!el) {
    res.json({ election: null });
    return;
  }
  const eligibleUsers = isSupervisor
    ? db.users.filter((u) => u.role !== 'admin' && u.role !== 'staff' && u.status === 'active')
    : [];
  const voters = db.vote_voters.filter((v) => v.election_id === el.id);
  const hasVoted = !isSupervisor && voters.some((v) => v.user_id === user.id);
  const showResults = el.status !== 'draft' && (isSupervisor || el.proclaimed === 1);

  const voteCounts: Record<number, number> = {};
  let blankCount = 0;
  if (showResults) {
    for (const b of db.vote_ballots.filter((x) => x.election_id === el.id)) {
      if (b.candidate_id === 0) blankCount++;
      else voteCounts[b.candidate_id] = (voteCounts[b.candidate_id] || 0) + 1;
    }
  }

  const candidates = db.vote_candidates
    .filter((c) => c.election_id === el.id)
    .sort((a, b) => a.id - b.id)
    .map((c) => {
      const photo = db.files.find((f) => f.owner_type === 'vote_photo' && Number(f.owner_id) === c.id);
      const pdf = db.files.find((f) => f.owner_type === 'vote_pdf' && Number(f.owner_id) === c.id);
      return {
        ...c,
        photo_id: photo ? photo.id : null,
        pdf_file: pdf ? (({ data_base64: _, ...rest }) => rest)(pdf) : null,
        votes: showResults ? voteCounts[c.id] || 0 : undefined,
      };
    });

  const byLevelMap: Record<string, { total: number; done: number }> = {};
  if (isSupervisor) {
    const votedUserSet = new Set(voters.map((v) => v.user_id));
    for (const eu of eligibleUsers) {
      if (!byLevelMap[eu.level]) byLevelMap[eu.level] = { total: 0, done: 0 };
      byLevelMap[eu.level].total++;
      if (votedUserSet.has(eu.id)) byLevelMap[eu.level].done++;
    }
  }

  let votersList:
    | Array<{ name: string; email: string; kairos_id: string; promo: string; klass: string; voted_at: number }>
    | undefined;
  if (isSupervisor && el.status === 'closed') {
    const rosterKairosByEmail = new Map<string, string>();
    for (const cls of db.classes) {
      for (const entry of cls.roster || []) {
        const k = normalizeKairosId(entry.kairos_id);
        if (entry.email && k) rosterKairosByEmail.set(canonicalEmail(entry.email), k);
      }
    }
    votersList = [...voters]
      .sort((a, b) => a.voted_at - b.voted_at)
      .map((v) => {
        const vu = db.users.find((u) => u.id === v.user_id);
        const email = vu?.email || '';
        const kairosId =
          normalizeKairosId(vu?.kairos_id) || (email ? rosterKairosByEmail.get(canonicalEmail(email)) || '' : '');
        return {
          name: vu?.name || 'Étudiant',
          email,
          kairos_id: kairosId,
          promo: vu ? promoName(db, vu.level) : '',
          klass: vu?.klass || '',
          voted_at: v.voted_at,
        };
      });
  }

  res.json({
    election: {
      ...el,
      candidates,
      has_voted: hasVoted,
      eligible_count: isSupervisor ? eligibleUsers.length : 0,
      voted_count: isSupervisor ? voters.length : 0,
      blank_count: showResults ? blankCount : null,
      by_level: isSupervisor ? Object.entries(byLevelMap).map(([level, stat]) => ({ level, ...stat })) : [],
      voters_list: votersList,
    },
  });
}

export async function createElection(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const latest = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (latest && latest.status !== 'closed') {
    res.status(400).json({ error: 'Clôture ou supprime le scrutin en cours avant d’en créer un nouveau.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120) || "Élection présidentielle de l'ESTM";
  db.vote_elections.push({ id: nextId(db, 'vote_elections'), title, status: 'draft', proclaimed: 0, created_at: nowSec() });
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteElection(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (!el || el.status === 'open') {
    res.status(400).json({ error: 'Impossible de supprimer un scrutin ouvert.' });
    return;
  }
  const candIds = new Set(db.vote_candidates.filter((c) => c.election_id === el.id).map((c) => c.id));
  db.files = db.files.filter((f) => !((f.owner_type === 'vote_photo' || f.owner_type === 'vote_pdf') && candIds.has(Number(f.owner_id))));
  db.vote_candidates = db.vote_candidates.filter((c) => c.election_id !== el.id);
  db.vote_voters = db.vote_voters.filter((v) => v.election_id !== el.id);
  db.vote_ballots = db.vote_ballots.filter((b) => b.election_id !== el.id);
  db.vote_elections = db.vote_elections.filter((x) => x.id !== el.id);
  await saveDb(db);
  res.json({ ok: true });
}

export async function createCandidate(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (!el || el.status !== 'draft') {
    res.status(400).json({ error: 'Le scrutin doit être en préparation.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const klass = String(req.body?.klass || '').trim().slice(0, 80);
  const slogan = String(req.body?.slogan || '').trim().slice(0, 140);
  const program = String(req.body?.program || '').trim().slice(0, 1500);
  if (!name || !req.body?.photo) {
    res.status(400).json({ error: 'Nom et photo du candidat requis.' });
    return;
  }
  const cid = nextId(db, 'vote_candidates');
  const photoRes = validateAndBuildStoredFile(req.body.photo, 'vote_photo', cid, user.id, ['image']);
  if (photoRes.error || !photoRes.file) {
    res.status(400).json({ error: photoRes.error || 'Photo invalide.' });
    return;
  }
  let pdfFile = null;
  if (req.body?.program_pdf) {
    const pdfRes = validateAndBuildStoredFile(req.body.program_pdf, 'vote_pdf', cid, user.id, ['doc'], 'pdf');
    if (pdfRes.error || !pdfRes.file) {
      res.status(400).json({ error: pdfRes.error || 'PDF invalide.' });
      return;
    }
    pdfFile = pdfRes.file;
  }
  db.vote_candidates.push({ id: cid, election_id: el.id, name, klass, slogan, program, created_at: nowSec() });
  db.files.push(photoRes.file);
  if (pdfFile) db.files.push(pdfFile);
  notifyEveryone(db, user.id, 'vote', 'Vote Numérique : nouveau candidat', `${name} est candidat(e) à la présidence de l'ESTM.`, '/?page=vote');
  await saveDb(db);
  res.json({ ok: true, id: cid });
}

export async function deleteCandidate(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const cid = Number(req.params.id);
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (!el || el.status !== 'draft') {
    res.status(400).json({ error: 'Impossible après ouverture.' });
    return;
  }
  db.vote_candidates = db.vote_candidates.filter((c) => !(c.id === cid && c.election_id === el.id));
  db.files = db.files.filter((f) => !((f.owner_type === 'vote_photo' || f.owner_type === 'vote_pdf') && Number(f.owner_id) === cid));
  await saveDb(db);
  res.json({ ok: true });
}

export async function uploadCandidatePdf(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const cid = Number(req.params.id);
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  const cand = el ? db.vote_candidates.find((c) => c.id === cid && c.election_id === el.id) : null;
  if (!el || !cand || el.status === 'closed') {
    res.status(400).json({ error: 'Impossible.' });
    return;
  }
  if (req.body?.remove) {
    db.files = db.files.filter((f) => !(f.owner_type === 'vote_pdf' && Number(f.owner_id) === cid));
    await saveDb(db);
    res.json({ ok: true });
    return;
  }
  const pdfRes = validateAndBuildStoredFile(req.body?.program_pdf, 'vote_pdf', cid, user.id, ['doc'], 'pdf');
  if (pdfRes.error || !pdfRes.file) {
    res.status(400).json({ error: pdfRes.error || 'PDF requis.' });
    return;
  }
  db.files = db.files.filter((f) => !(f.owner_type === 'vote_pdf' && Number(f.owner_id) === cid));
  db.files.push(pdfRes.file);
  if (!req.body?.silent) {
    notifyEveryone(db, user.id, 'vote', `Vote Numérique : programme de ${cand.name}`, 'Le programme en PDF est disponible.', '/?page=vote');
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateVoteStatus(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (!el) {
    res.status(404).json({ error: 'Aucun scrutin.' });
    return;
  }
  const action = String(req.body?.action || '');
  if (action === 'open' && el.status === 'draft') {
    const count = db.vote_candidates.filter((c) => c.election_id === el.id).length;
    if (count < 2) {
      res.status(400).json({ error: 'Il faut au moins deux candidats pour ouvrir le vote.' });
      return;
    }
    el.status = 'open';
    el.opened_at = nowSec();
    notifyEveryone(db, user.id, 'vote', 'Vote Numérique : le scrutin est ouvert', "Choisis ton candidat à la présidence de l'ESTM. Ton vote est secret.", '/?page=vote');
  } else if (action === 'close' && el.status === 'open') {
    el.status = 'closed';
  } else if (action === 'proclaim' && el.status === 'closed') {
    el.proclaimed = 1;
    notifyEveryone(db, user.id, 'vote', 'Vote Numérique : proclamation des résultats', 'Les résultats officiels sont proclamés.', '/?page=vote');
  } else if (action === 'hide') {
    el.proclaimed = 0;
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function castVote(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role === 'admin' || isStaffOk(user)) {
    res.status(403).json({ error: 'Les superviseurs ne votent pas.' });
    return;
  }
  const el = [...db.vote_elections].sort((a, b) => b.id - a.id)[0];
  if (!el || el.status !== 'open') {
    res.status(400).json({ error: 'Le scrutin n’est pas ouvert.' });
    return;
  }
  if (db.vote_voters.some((v) => v.election_id === el.id && v.user_id === user.id)) {
    res.status(409).json({ error: 'Tu as déjà voté : un seul vote par personne.' });
    return;
  }
  const choice = req.body?.choice;
  const candidateId = choice === 'blank' ? 0 : Number(choice);
  if (choice !== 'blank' && !db.vote_candidates.some((c) => c.id === candidateId && c.election_id === el.id)) {
    res.status(400).json({ error: 'Candidat invalide.' });
    return;
  }
  db.vote_voters.push({ election_id: el.id, user_id: user.id, voted_at: nowSec() });
  db.vote_ballots.push({ token: crypto.randomBytes(16).toString('hex'), election_id: el.id, candidate_id: candidateId });
  notifyUser(db, user.id, 'vote', 'Ton vote est enregistré', 'Merci d’avoir voté. Ton choix reste secret.', '/?page=vote');
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- AGENDA ----------------
export async function listAgenda(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db } = ctx;
  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
  const upcoming = db.events.filter((e) => e.starts_at >= todayStart).sort((a, b) => a.starts_at - b.starts_at);
  const past = db.events.filter((e) => e.starts_at < todayStart).sort((a, b) => b.starts_at - a.starts_at).slice(0, 5);
  res.json({ upcoming, past });
}

export async function createAgenda(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const day = String(req.body?.day || '');
  const hour = /^\d{2}:\d{2}$/.test(String(req.body?.hour || '')) ? String(req.body.hour) : '09:00';
  const place = String(req.body?.place || '').trim().slice(0, 100);
  const note = String(req.body?.note || '').trim().slice(0, 600);
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Math.floor(new Date(`${day}T${hour}:00`).getTime() / 1000) : NaN;
  if (title.length < 3 || Number.isNaN(ts)) {
    res.status(400).json({ error: 'Donne un titre et une date.' });
    return;
  }
  db.events.push({ id: nextId(db, 'events'), title, place, note, starts_at: ts, author_id: user.id, reminded: 0, created_at: nowSec() });
  notifyEveryone(db, user.id, 'agenda', 'Nouvel événement', `${title} · ${day} à ${hour}`, '/?page=agenda');
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteAgenda(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const eid = Number(req.params.id);
  db.events = db.events.filter((e) => e.id !== eid);
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- TEAM KANBAN ----------------
export async function listTeam(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Accès réservé.' });
    return;
  }
  const members = db.users
    .filter((u) => u.status === 'active' && (u.role === 'admin' || (u.role === 'staff' && u.staff_ok === 1)))
    .map(sanitizeUser);
  const map = new Map(members.map((m) => [m.id, m.name]));
  const tasks = [...db.team_tasks]
    .sort((a, b) => (a.due === '' ? 1 : 0) - (b.due === '' ? 1 : 0) || a.due.localeCompare(b.due) || b.id - a.id)
    .map((t) => ({
      ...t,
      assignee_name: t.assignee_id > 0 ? map.get(t.assignee_id) || 'Ancien membre' : "Toute l'équipe",
    }));
  res.json({ tasks, members });
}

export async function createTeamTask(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 140);
  const note = String(req.body?.note || '').trim().slice(0, 800);
  const assignee_id = Number(req.body?.assignee_id || 0);
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.due || '')) ? String(req.body.due) : '';
  if (title.length < 3) {
    res.status(400).json({ error: 'Donne un titre (3 caractères minimum).' });
    return;
  }
  db.team_tasks.push({
    id: nextId(db, 'team_tasks'),
    title,
    note,
    assignee_id,
    due,
    status: 'todo',
    author_id: user.id,
    created_at: nowSec(),
    done_at: 0,
  });
  const teamIds =
    assignee_id > 0
      ? [assignee_id]
      : db.users.filter((u) => u.status === 'active' && (u.role === 'admin' || isStaffOk(u))).map((u) => u.id);
  for (const id of teamIds) {
    if (id !== user.id) notifyUser(db, id, 'team', 'Nouvelle tâche', `${user.name} : ${title}`, '/?page=team');
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function updateTeamTask(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const tid = Number(req.params.id);
  const t = db.team_tasks.find((x) => x.id === tid);
  const status = String(req.body?.status || '') as 'todo' | 'doing' | 'done';
  if (!t || !['todo', 'doing', 'done'].includes(status)) {
    res.status(400).json({ error: 'Invalide.' });
    return;
  }
  const prevStatus = t.status;
  t.status = status;
  t.done_at = status === 'done' ? nowSec() : 0;
  if (prevStatus !== status) {
    const statusLabel = status === 'done' ? 'Terminée' : status === 'doing' ? 'En cours' : 'À faire';
    const notifyIds = new Set<number>();
    if (t.assignee_id > 0 && t.assignee_id !== user.id) notifyIds.add(t.assignee_id);
    if (t.author_id > 0 && t.author_id !== user.id) notifyIds.add(t.author_id);
    for (const nid of notifyIds) {
      notifyUser(db, nid, 'team', `Tâche ${statusLabel.toLowerCase()} : ${t.title}`, `Mise à jour par ${user.name}.`, '/?page=team');
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function deleteTeamTask(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = db.team_tasks.find((x) => x.id === tid);
  if (!t || (user.role !== 'admin' && t.author_id !== user.id)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  db.team_tasks = db.team_tasks.filter((x) => x.id !== tid);
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- SUGGESTIONS ----------------
export async function listSuggestions(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const isAdmin = user.role === 'admin';
  const userMap = new Map(db.users.map((u) => [u.id, u]));

  if (!isAdmin) {
    const clear = db.sugg_clear.find((c) => c.owner_id === user.id && c.viewer_id === user.id)?.upto_id || 0;
    const msgs = db.sugg_msgs
      .filter((m) => m.user_id === user.id && m.id > clear && m.cancelled_at === 0)
      .sort((a, b) => a.id - b.id);
    for (const m of msgs) {
      if (m.from_admin === 1) m.seen = 1;
    }
    await saveDb(db);
    res.json({
      threads: [
        {
          owner_id: user.id,
          owner_name: user.name,
          owner_level: promoName(db, user.level),
          owner_klass: user.klass,
          archived: false,
          unseen_count: 0,
          messages: msgs,
        },
      ],
    });
    return;
  }

  const ownerIds = Array.from(new Set(db.sugg_msgs.map((m) => m.user_id)));
  const threads = ownerIds
    .map((oid) => {
      const ou = userMap.get(oid);
      if (!ou) return null;
      const clear = db.sugg_clear.find((c) => c.owner_id === oid && c.viewer_id === user.id)?.upto_id || 0;
      const msgs = db.sugg_msgs.filter((m) => m.user_id === oid && m.id > clear).sort((a, b) => a.id - b.id);
      if (msgs.length === 0) return null;
      const archived = db.sugg_arch.some((a) => a.owner_id === oid);
      const unseen = msgs.filter((m) => m.from_admin === 0 && m.seen === 0 && m.cancelled_at === 0).length;
      return {
        owner_id: oid,
        owner_name: ou.name,
        owner_level: promoName(db, ou.level),
        owner_klass: ou.klass,
        archived,
        unseen_count: unseen,
        messages: msgs,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => (b.messages[b.messages.length - 1]?.id || 0) - (a.messages[a.messages.length - 1]?.id || 0));

  res.json({ threads });
}

export async function createSuggestion(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const body = String(req.body?.body || '').trim().slice(0, 3000);
  if (!body) {
    res.status(400).json({ error: 'Écris un message.' });
    return;
  }
  const isAdmin = user.role === 'admin';
  const ownerId = isAdmin ? Number(req.body?.owner_id || 0) : user.id;
  if (!ownerId || (isAdmin && !db.users.some((u) => u.id === ownerId))) {
    res.status(400).json({ error: 'Destinataire requis.' });
    return;
  }
  db.sugg_msgs.push({
    id: nextId(db, 'sugg_msgs'),
    user_id: ownerId,
    from_admin: isAdmin ? 1 : 0,
    body,
    created_at: nowSec(),
    seen: 0,
    cancelled_at: 0,
  });
  if (isAdmin) {
    for (const m of db.sugg_msgs) {
      if (m.user_id === ownerId && m.from_admin === 0) m.seen = 1;
    }
    notifyMerge(db, [ownerId], 'sugg', '/?page=suggestions', (n) => [
      n === 1 ? "Réponse de l'administrateur" : `${n} réponses de l'administrateur`,
      body.slice(0, 100),
    ]);
  } else {
    db.sugg_arch = db.sugg_arch.filter((a) => a.owner_id !== ownerId);
    const admins = db.users.filter((u) => u.role === 'admin' && u.status === 'active').map((u) => u.id);
    if (admins.length) {
      notifyMerge(db, admins, 'sugg', '/?page=suggestions', () => [`Nouvelle suggestion · ${user.name}`, body.slice(0, 100)]);
    }
  }
  await saveDb(db);
  res.json({ ok: true });
}

export async function cancelSuggestion(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const mid = Number(req.params.id);
  const m = db.sugg_msgs.find((x) => x.id === mid && x.cancelled_at === 0);
  const isOwn = m && ((user.role === 'admin' && m.from_admin === 1) || (user.role !== 'admin' && m.user_id === user.id && m.from_admin === 0));
  if (!m || !isOwn) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  m.cancelled_at = nowSec();
  await saveDb(db);
  res.json({ ok: true });
}

export async function clearSuggestions(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const ownerId = user.role === 'admin' ? Number(req.body?.owner_id || 0) : user.id;
  const maxId = db.sugg_msgs.filter((m) => m.user_id === ownerId).reduce((mx, m) => Math.max(mx, m.id), 0);
  const ex = db.sugg_clear.find((c) => c.owner_id === ownerId && c.viewer_id === user.id);
  if (ex) ex.upto_id = maxId;
  else db.sugg_clear.push({ owner_id: ownerId, viewer_id: user.id, upto_id: maxId });
  await saveDb(db);
  res.json({ ok: true });
}

export async function archiveSuggestions(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  const ownerId = Number(req.body?.owner_id || 0);
  if (db.sugg_arch.some((a) => a.owner_id === ownerId)) {
    db.sugg_arch = db.sugg_arch.filter((a) => a.owner_id !== ownerId);
  } else {
    db.sugg_arch.push({ owner_id: ownerId, at: nowSec() });
  }
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- ASSISTANT ESTM ----------------
export async function getAssistant(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const history = db.ai_chat.filter((m) => m.user_id === user.id).slice(-30);
  const day = new Date().toISOString().slice(0, 10);
  const used = db.ai_usage.find((u) => u.user_id === user.id && u.day === day)?.n || 0;
  res.json({ history, used, limit: Number(db.settings.ai_limit || 15) });
}

export async function askAssistant(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  if (db.settings.ai_on === '0') {
    res.status(403).json({ error: "L'Assistant ESTM est actuellement désactivé par l'administrateur." });
    return;
  }
  const question = String(req.body?.question || '').trim().slice(0, 600);
  if (question.length < 2) {
    res.status(400).json({ error: 'Pose une question.' });
    return;
  }
  const day = new Date().toISOString().slice(0, 10);
  const limit = Math.max(1, Number(db.settings.ai_limit || 15));
  let usage = db.ai_usage.find((u) => u.user_id === user.id && u.day === day);
  if (!usage) {
    usage = { user_id: user.id, day, n: 0 };
    db.ai_usage.push(usage);
  }
  if (usage.n >= limit && user.role !== 'admin') {
    res.status(429).json({ error: `Limite quotidienne atteinte (${limit} questions par jour).` });
    return;
  }

  let result;
  try {
    result = await generateAssistantReply(db, user, space, question);
  } catch (err) {
    if (err instanceof AssistantServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    throw err;
  }

  const now = nowSec();
  db.ai_chat.push({ id: nextId(db, 'ai_chat'), user_id: user.id, role: 'user', body: question, created_at: now });
  const assistantMsg = {
    id: nextId(db, 'ai_chat'),
    user_id: user.id,
    role: 'assistant' as const,
    body: result.answer,
    created_at: nowSec(),
    meta: result.meta,
  };
  db.ai_chat.push(assistantMsg);
  usage.n += 1;
  await saveDb(db);
  res.json({ ok: true, answer: result.answer, meta: result.meta, message: assistantMsg });
}

export async function clearAssistant(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  db.ai_chat = db.ai_chat.filter((m) => m.user_id !== user.id);
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- QUESTIONNAIRE (SONDAGE) ----------------
export async function getSondage(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const open = db.settings.survey_open !== '0';
  if (user.role === 'admin') {
    const totalStudents = db.users.filter((u) => u.role === 'student' || u.role === 'manager').length;
    const responses = db.survey_resp.map((r) => ({ promo: r.promo, answers: r.answers, updated_at: r.updated_at }));
    res.json({ open, total_students: totalStudents, responses, mine: null });
    return;
  }
  const mine = db.survey_resp.find((r) => r.user_id === user.id)?.answers || null;
  res.json({ open, total_students: 0, responses: [], mine });
}

export async function submitSondage(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role === 'admin') {
    if (req.body?.action === 'toggle') {
      db.settings.survey_open = db.settings.survey_open === '0' ? '1' : '0';
      await saveDb(db);
      res.json({ ok: true });
      return;
    }
    if (req.body?.action === 'wipe') {
      if (!verifyPassword(String(req.body?.password || ''), user.password_hash)) {
        res.status(403).json({ error: 'Mot de passe incorrect.' });
        return;
      }
      db.survey_resp = [];
      secLog(db, clientIp(req), 'survey_wipe', 'Réponses du questionnaire effacées', user.id);
      await saveDb(db);
      res.json({ ok: true });
      return;
    }
  }
  const open = db.settings.survey_open !== '0';
  const existing = db.survey_resp.find((r) => r.user_id === user.id);
  if (!open && !existing) {
    res.status(403).json({ error: 'Le questionnaire est fermé.' });
    return;
  }
  const answers = req.body?.answers;
  if (!answers || typeof answers !== 'object') {
    res.status(400).json({ error: 'Réponses incomplètes.' });
    return;
  }
  const now = nowSec();
  if (existing) {
    existing.answers = answers;
    existing.updated_at = now;
  } else {
    db.survey_resp.push({ user_id: user.id, promo: user.level, answers, created_at: now, updated_at: now });
  }
  await saveDb(db);
  res.json({ ok: true });
}

// ---------------- MENTORAT ENTRE PROMOTIONS (INFERIEURE -> SUPERIEURE) ----------------
function mentoringUserSummary(
  db: Parameters<typeof promoName>[0],
  u?: { id: number; name: string; level: string; filiere: string; klass: string; bio: string; role: string }
) {
  if (!u) {
    return {
      id: 0,
      name: 'Étudiant',
      level: '',
      promo_name: '',
      rank: 0,
      level_label: '',
      filiere: '',
      klass: '',
      bio: '',
    };
  }
  const promo = db.promotions.find((p) => p.code === u.level);
  const rank = getStudentRank(db, u as Parameters<typeof getStudentRank>[1]);
  const levelLabel = promo?.level || (rank === 1 ? 'L1' : rank === 2 ? 'L2' : rank === 3 ? 'L3' : rank === 4 ? 'M1' : rank === 5 ? 'M2' : '');
  return {
    id: u.id,
    name: u.name,
    level: u.level,
    promo_name: promoName(db, u.level),
    rank,
    level_label: levelLabel,
    filiere: u.filiere || promo?.filiere || '',
    klass: u.klass || '',
    bio: u.bio || '',
  };
}

export async function getMentoring(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const myRank = getStudentRank(db, user);
  if (myRank <= 0) {
    res.json({ cycle: null, my_rank: 0, can_ask: false, can_receive: false, masters: [], mentors: [], threads: [] });
    return;
  }

  const canAsk = myRank < 5;
  const canReceive = myRank > 1;
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const myPromo = db.promotions.find((p) => p.code === user.level);
  const myFiliere = (user.filiere || myPromo?.filiere || '').toUpperCase();

  const mentors = canAsk
    ? db.users
        .filter((u) => {
          if (u.id === user.id || u.status !== 'active') return false;
          const targetRank = getStudentRank(db, u);
          return targetRank > myRank;
        })
        .map((u) => mentoringUserSummary(db, u))
        .sort((a, b) => {
          const aSame = myFiliere && a.filiere.toUpperCase() === myFiliere ? 0 : 1;
          const bSame = myFiliere && b.filiere.toUpperCase() === myFiliere ? 0 : 1;
          if (aSame !== bSame) return aSame - bSame;
          if (a.rank !== b.rank) return a.rank - b.rank;
          return a.name.localeCompare(b.name, 'fr');
        })
    : [];

  const threads = db.mentoring_threads
    .filter((t) => t.licence_user_id === user.id || t.master_user_id === user.id)
    .sort((a, b) => {
      const aNeedsMyReply =
        (a.master_user_id === user.id && a.last_from === 'licence') ||
        (a.licence_user_id === user.id && a.last_from === 'master');
      const bNeedsMyReply =
        (b.master_user_id === user.id && b.last_from === 'licence') ||
        (b.licence_user_id === user.id && b.last_from === 'master');
      if (aNeedsMyReply !== bNeedsMyReply) return aNeedsMyReply ? -1 : 1;
      return b.updated_at - a.updated_at || b.id - a.id;
    })
    .map((t) => {
      const roleInThread: 'asker' | 'mentor' = t.master_user_id === user.id ? 'mentor' : 'asker';
      const msgs = db.mentoring_msgs
        .filter((m) => m.thread_id === t.id)
        .sort((a, b) => a.id - b.id)
        .map((m) => ({
          ...m,
          author_name: userMap.get(m.user_id)?.name || 'Étudiant',
        }));
      return {
        ...t,
        role_in_thread: roleInThread,
        licence_student: mentoringUserSummary(db, userMap.get(t.licence_user_id)),
        master_student: mentoringUserSummary(db, userMap.get(t.master_user_id)),
        messages: msgs,
      };
    });

  res.json({
    cycle: myRank <= 3 ? 'licence' : 'master',
    my_rank: myRank,
    can_ask: canAsk,
    can_receive: canReceive,
    masters: mentors,
    mentors,
    threads,
  });
}

export async function createMentoringThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const myRank = getStudentRank(db, user);
  if (myRank <= 0 || myRank >= 5) {
    res.status(403).json({ error: 'Seuls les étudiants ayant une promotion supérieure peuvent initier une question.' });
    return;
  }

  const targetId = Number(req.body?.mentor_user_id ?? req.body?.master_user_id);
  if (!Number.isInteger(targetId) || targetId <= 0 || targetId === user.id) {
    res.status(400).json({ error: 'Sélectionne un étudiant d’une promotion supérieure.' });
    return;
  }
  const mentorUser = db.users.find((u) => u.id === targetId && u.status === 'active');
  const targetRank = mentorUser ? getStudentRank(db, mentorUser) : 0;
  if (!mentorUser || targetRank <= myRank) {
    res.status(400).json({ error: 'Tu peux uniquement adresser une question à un étudiant d’une promotion supérieure à la tienne.' });
    return;
  }

  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 3000);
  if (subject.length < 3 || body.length < 2) {
    res.status(400).json({ error: 'Donne un objet (3 caractères minimum) et écris ta question.' });
    return;
  }

  const now = nowSec();
  const tid = nextId(db, 'mentoring_threads');
  db.mentoring_threads.push({
    id: tid,
    licence_user_id: user.id,
    master_user_id: mentorUser.id,
    subject,
    status: 'open',
    last_from: 'licence',
    created_at: now,
    updated_at: now,
  });
  db.mentoring_msgs.push({
    id: nextId(db, 'mentoring_msgs'),
    thread_id: tid,
    user_id: user.id,
    from_role: 'licence',
    body,
    created_at: now,
  });

  const senderPromo = promoName(db, user.level);
  const preview = body.replace(/\s+/g, ' ').slice(0, 120);
  notifyUser(
    db,
    mentorUser.id,
    'mentoring',
    `Question de ${user.name} (${senderPromo})`,
    `${subject} — ${preview}`,
    `/?page=mentoring&t=${tid}`
  );

  await saveDb(db);
  res.json({ ok: true, id: tid });
}

export async function replyMentoringThread(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const myRank = getStudentRank(db, user);
  const tid = Number(req.params.id);
  const t = Number.isInteger(tid) ? db.mentoring_threads.find((x) => x.id === tid) : undefined;

  if (myRank <= 0 || !t) {
    res.status(404).json({ error: 'Discussion introuvable.' });
    return;
  }
  const isAskerParticipant = t.licence_user_id === user.id;
  const isMentorParticipant = t.master_user_id === user.id;
  if (!isAskerParticipant && !isMentorParticipant) {
    res.status(404).json({ error: 'Discussion introuvable.' });
    return;
  }

  const body = String(req.body?.body || '').trim().slice(0, 3000);
  if (body.length < 1) {
    res.status(400).json({ error: 'Écris un message avant d’envoyer.' });
    return;
  }

  const now = nowSec();
  db.mentoring_msgs.push({
    id: nextId(db, 'mentoring_msgs'),
    thread_id: tid,
    user_id: user.id,
    from_role: isMentorParticipant ? 'master' : 'licence',
    body,
    created_at: now,
  });
  t.last_from = isMentorParticipant ? 'master' : 'licence';
  t.status = isMentorParticipant ? 'answered' : 'open';
  t.updated_at = now;

  const preview = body.replace(/\s+/g, ' ').slice(0, 120);
  const senderPromo = promoName(db, user.level);
  if (isMentorParticipant) {
    notifyUser(
      db,
      t.licence_user_id,
      'mentoring',
      `Réponse de ${user.name} (${senderPromo})`,
      `${t.subject} — ${preview}`,
      `/?page=mentoring&t=${tid}`
    );
  } else {
    notifyUser(
      db,
      t.master_user_id,
      'mentoring',
      `Nouvelle question de ${user.name} (${senderPromo})`,
      `${t.subject} — ${preview}`,
      `/?page=mentoring&t=${tid}`
    );
  }

  await saveDb(db);
  res.json({ ok: true });
}

export async function markMentoringThreadRead(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  const tid = Number(req.params.id);
  const t = Number.isInteger(tid) ? db.mentoring_threads.find((x) => x.id === tid) : undefined;
  if (!t || (t.licence_user_id !== user.id && t.master_user_id !== user.id)) {
    res.status(404).json({ error: 'Discussion introuvable.' });
    return;
  }
  const targetUrl = `/?page=mentoring&t=${tid}`;
  const now = nowSec();
  let marked = 0;
  for (const n of db.notifications) {
    if (n.user_id === user.id && n.kind === 'mentoring' && n.url === targetUrl && n.read_at === 0) {
      n.read_at = now;
      marked++;
    }
  }
  if (marked > 0) {
    await saveDb(db, { skipPushFlush: true });
  }
  res.json({ ok: true, marked });
}
