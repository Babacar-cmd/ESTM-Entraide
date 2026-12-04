import type { Request, Response } from 'express';
import { ADM } from '../models/databaseModel.ts';
import { isStaffOk, officeStats } from '../models/domainModel.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

export async function getHome(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user, space } = ctx;
  const leanView = user.role === 'staff' || (user.role === 'admin' && space === ADM);
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const todayStart = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);

  if (leanView) {
    const upcoming_events = db.events
      .filter((e) => e.starts_at >= todayStart)
      .sort((a, b) => a.starts_at - b.starts_at)
      .slice(0, 4);
    const pending_tasks = db.team_tasks
      .filter((t) => t.status !== 'done' && (t.assignee_id === 0 || t.assignee_id === user.id || user.role === 'admin'))
      .sort((a, b) => (a.due === '' ? 1 : 0) - (b.due === '' ? 1 : 0) || a.due.localeCompare(b.due))
      .slice(0, 5)
      .map((t) => ({ ...t, assignee_name: t.assignee_id ? userMap.get(t.assignee_id)?.name || 'Membre' : "Toute l'équipe" }));
    const recent_journal = [...db.journal_posts]
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 3)
      .map((j) => ({
        ...j,
        author_name: j.author_id ? userMap.get(j.author_id)?.name || 'Rédaction' : 'Administration ESTM',
        files: db.files.filter((f) => f.owner_type === 'journal' && Number(f.owner_id) === j.id).map(({ data_base64: _, ...r }) => r),
      }));

    res.json({
      lean_view: true,
      office_stats: officeStats(db),
      upcoming_events,
      pending_tasks,
      recent_journal,
    });
    return;
  }

  const open_questions = db.posts
    .filter((p) => p.level === space && p.type === 'question' && p.solved === 0)
    .sort((a, b) => b.pinned - a.pinned || b.created_at - a.created_at)
    .slice(0, 6)
    .map((p) => {
      const au = userMap.get(p.user_id);
      return {
        ...p,
        user_name: au?.name || 'Étudiant',
        user_klass: au?.klass || '',
        replies_count: db.replies.filter((r) => r.post_id === p.id).length,
        likes_count: db.likes.filter((l) => l.target_type === 'post' && l.target_id === p.id).length,
        liked: db.likes.some((l) => l.target_type === 'post' && l.target_id === p.id && l.user_id === user.id),
      };
    });

  const upcoming_events = db.events
    .filter((e) => e.starts_at >= todayStart)
    .sort((a, b) => a.starts_at - b.starts_at)
    .slice(0, 4);

  const my_groups = db.workgroups
    .filter((g) => g.level === space && db.group_members.some((m) => m.group_id === g.id && m.user_id === user.id))
    .slice(0, 4)
    .map((g) => ({
      ...g,
      members_count: db.group_members.filter((m) => m.group_id === g.id).length,
    }));

  const promoSubIds = new Set(db.subjects.filter((s) => s.level === space).map((s) => s.id));
  const recent_messages = db.messages
    .filter((m) => m.scope === `promo:${space}` || (m.scope.startsWith('sub:') && promoSubIds.has(Number(m.scope.slice(4)))))
    .sort((a, b) => b.id - a.id)
    .slice(0, 6)
    .map((m) => {
      const au = userMap.get(m.user_id);
      return { ...m, user_name: au?.name || 'Membre', user_klass: au?.klass || '' };
    });

  const subject_counts: Record<number, number> = {};
  for (const sid of promoSubIds) {
    const pCount = db.posts.filter((p) => p.level === space && p.subject_id === sid).length;
    const mCount = db.messages.filter((m) => m.scope === `sub:${sid}`).length;
    subject_counts[sid] = pCount + mCount;
  }

  res.json({
    lean_view: false,
    open_questions,
    upcoming_events,
    my_groups,
    recent_messages,
    subject_counts,
  });
}

export async function getStats(req: Request, res: Response): Promise<void> {
  const ctx = await requireAuth(req, res);
  if (!ctx) return;
  const { db, user } = ctx;
  if (user.role !== 'admin' && !isStaffOk(user)) {
    res.status(403).json({ error: 'Non autorisé.' });
    return;
  }
  res.json(officeStats(db));
}
