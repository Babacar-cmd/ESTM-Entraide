import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Heart,
  HelpCircle,
  MessageCircle,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ago, apiFetch, filesToPayloads } from '../../models/apiClient';
import {
  Avatar,
  ClassBadge,
  ConfirmModal,
  EmptyState,
  FileAttachments,
  FilePicker,
  MarkdownBody,
  SubjectChip,
} from '../components/UiPrimitives';
import type { AppBootstrap, Post } from '../../models/types';

export function HelpPage({
  bootstrap,
  selectedPostId,
  onSelectPost,
  onToast,
}: {
  bootstrap: AppBootstrap;
  selectedPostId: number | null;
  onSelectPost: (id: number | null) => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'all' | 'open' | 'solved' | 'discussion'>('all');
  const [subjectId, setSubjectId] = useState<string>('');
  const [query, setQuery] = useState('');

  // Compose modal/panel
  const [showNew, setShowNew] = useState(false);
  const [newType, setNewType] = useState<'question' | 'discussion'>('question');
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadList = async (overrideQuery?: string) => {
    setLoading(true);
    try {
      const activeQuery = overrideQuery !== undefined ? overrideQuery : query;
      const qs = new URLSearchParams({ type: 'help', status });
      if (subjectId) qs.set('subject_id', subjectId);
      if (activeQuery.trim()) qs.set('q', activeQuery.trim());
      const res = await apiFetch<{ items: Post[] }>(`/api/posts?${qs.toString()}`);
      setItems(res.items);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedPostId) loadList();
  }, [bootstrap.space, status, subjectId, selectedPostId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payloads = await filesToPayloads(newFiles, 3);
      const res = await apiFetch<{ id: number }>('/api/posts', {
        method: 'POST',
        body: {
          type: newType,
          title: newTitle,
          subject_id: newSubject ? Number(newSubject) : null,
          body: newBody,
          files: payloads,
        },
      });
      setShowNew(false);
      setNewTitle('');
      setNewBody('');
      setNewFiles([]);
      onToast('Publication ajoutée.');
      onSelectPost(res.id);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSubmitting(false);
    }
  };

  if (selectedPostId) {
    return (
      <PostDetailView
        bootstrap={bootstrap}
        postId={selectedPostId}
        onBack={() => onSelectPost(null)}
        onToast={onToast}
      />
    );
  }

  const subjectMap = new Map(bootstrap.subjects.map((s) => [s.id, s]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Entraide & Questions</h1>
          <p className="text-sm text-[var(--ink-2)]">
            Pose tes questions de cours, aide tes camarades et épingle les meilleures solutions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Poser une question
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleCreate} className="estm-card p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold">Nouvelle publication</h2>
            <div className="flex gap-1.5 rounded-xl bg-[var(--paper-2)] p-1">
              {(['question', 'discussion'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewType(t)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer ${
                    newType === t ? 'bg-[var(--paper)] text-[var(--blue)] shadow-xs' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {t === 'question' ? 'Question de cours' : 'Discussion'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold">Titre clair</label>
              <input
                className="estm-input"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex. Erreur de jointure SQL ou compréhension d'un algorithme..."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Matière</label>
              <select className="estm-input" value={newSubject} onChange={(e) => setNewSubject(e.target.value)}>
                <option value="">Toutes / Général</option>
                {bootstrap.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.semester ? ` (${s.semester})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">
              Détails (entoure le code avec <code className="font-mono">```</code>)
            </label>
            <textarea
              className="estm-input min-h-[110px]"
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Explique ce que tu as essayé ou colle ton extrait de code..."
            />
          </div>

          <FilePicker files={newFiles} onChange={setNewFiles} max={3} />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={submitting} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {submitting ? 'Publication...' : 'Publier'}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="estm-card p-3.5 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'Tout'],
            ['open', 'Ouvertes'],
            ['solved', 'Résolues'],
            ['discussion', 'Discussions'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setStatus(k as typeof status)}
              className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                status === k
                  ? 'bg-[var(--blue)] text-white'
                  : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <select
          className="estm-input w-full sm:w-auto md:max-w-[230px] !py-1.5 !text-xs"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
        >
          <option value="">Toutes les matières</option>
          {bootstrap.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}{s.semester ? ` (${s.semester})` : ''}
            </option>
          ))}
        </select>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadList();
          }}
          className="flex w-full md:flex-1 min-w-0 items-center gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              className="estm-input !py-1.5 !pl-8 !pr-7 !text-xs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher une question..."
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  void loadList('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer"
                title="Effacer la recherche"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="estm-btn-primary min-h-[38px] px-3 sm:px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            Rechercher
          </button>
        </form>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="estm-card h-28 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<HelpCircle className="h-6 w-6" />}
          title="Aucune question trouvée"
          hint="Modifie les filtres ou pose une nouvelle question à ta promotion."
        />
      ) : (
        <div className="space-y-3">
          {items.map((p) => {
            const sub = p.subject_id ? subjectMap.get(p.subject_id) : null;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPost(p.id)}
                className="estm-card flex w-full flex-col gap-2.5 p-4 text-left hover:border-[var(--blue)] hover:-translate-y-[1px] transition-all cursor-pointer sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {p.pinned === 1 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--gold-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--s7)]">
                        <Pin className="h-3 w-3" /> Épinglé
                      </span>
                    )}
                    {p.type === 'question' && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          p.solved === 1
                            ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                            : 'bg-[var(--blue-soft)] text-[var(--blue)]'
                        }`}
                      >
                        {p.solved === 1 ? 'Résolue' : 'Ouverte'}
                      </span>
                    )}
                    {sub && <SubjectChip subject={sub} />}
                  </div>

                  <h3 className="font-display text-base font-bold text-[var(--ink)]">{p.title}</h3>
                  {p.body && <p className="text-xs text-[var(--ink-2)] line-clamp-2">{p.body}</p>}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-3)]">
                    <span>{p.user_name}</span>
                    <ClassBadge klass={p.user_klass} />
                    <span>{ago(p.created_at)}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 text-xs font-semibold text-[var(--ink-2)] tabular-nums">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--paper-2)] px-2.5 py-1">
                    <MessageCircle className="h-3.5 w-3.5 text-[var(--blue)]" /> {p.replies_count}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--paper-2)] px-2.5 py-1">
                    <Heart className={`h-3.5 w-3.5 ${p.liked ? 'fill-rose-500 text-rose-500' : ''}`} /> {p.likes_count}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PostDetailView({
  bootstrap,
  postId,
  onBack,
  onToast,
}: {
  bootstrap: AppBootstrap;
  postId: number;
  onBack: () => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [post, setPost] = useState<Post | null>(null);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ post: Post }>(`/api/posts/${postId}`);
      setPost(res.post);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
      onBack();
    }
  };

  useEffect(() => {
    load();
  }, [postId]);

  if (!post) {
    return <div className="estm-card h-64 animate-pulse" />;
  }

  const me = bootstrap.user!;
  const isMod = me.role === 'admin' || (me.role === 'manager' && me.level === post.level);
  const isAuthor = me.id === post.user_id;
  const sub = post.subject_id ? bootstrap.subjects.find((s) => s.id === post.subject_id) : null;

  const submitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/api/posts/${post.id}/reply`, {
        method: 'POST',
        body: { body: replyText },
      });
      setReplyText('');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const toggleLike = async (target_type: 'post' | 'reply', target_id: number) => {
    const prev = post;
    if (target_type === 'post') {
      const nextLiked = !post.liked;
      setPost({
        ...post,
        liked: nextLiked,
        likes_count: Math.max(0, post.likes_count + (nextLiked ? 1 : -1)),
      });
    } else {
      setPost({
        ...post,
        replies: (post.replies || []).map((r) => {
          if (r.id !== target_id) return r;
          const nextLiked = !r.liked;
          return {
            ...r,
            liked: nextLiked,
            likes_count: Math.max(0, r.likes_count + (nextLiked ? 1 : -1)),
          };
        }),
      });
    }
    try {
      await apiFetch('/api/likes', { method: 'POST', body: { target_type, target_id } });
    } catch (ex) {
      setPost(prev);
      onToast((ex as Error).message, 'err');
    }
  };

  const acceptReply = async (replyId: number) => {
    const prev = post;
    const nextId = post.accepted_reply_id === replyId ? null : replyId;
    setPost({
      ...post,
      accepted_reply_id: nextId,
      solved: nextId ? 1 : 0,
    });
    try {
      await apiFetch(`/api/posts/${post.id}/accept`, { method: 'POST', body: { reply_id: replyId } });
    } catch (ex) {
      setPost(prev);
      onToast((ex as Error).message, 'err');
    }
  };

  const togglePin = async () => {
    const prev = post;
    setPost({ ...post, pinned: post.pinned ? 0 : 1 });
    try {
      await apiFetch(`/api/posts/${post.id}/pin`, { method: 'POST' });
    } catch (ex) {
      setPost(prev);
      onToast((ex as Error).message, 'err');
    }
  };

  const deletePost = async () => {
    if (deletingPost) return;
    setDeletingPost(true);
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      setConfirmDelete(false);
      onToast('Publication supprimée.');
      onBack();
    } catch (ex) {
      setConfirmDelete(false);
      onToast((ex as Error).message, 'err');
    } finally {
      setDeletingPost(false);
    }
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--blue)] hover:underline cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" /> Retour à l’entraide
      </button>

      <article className="estm-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {post.type === 'question' && (
                <span
                  className={`rounded-md px-2.5 py-0.5 text-xs font-bold ${
                    post.solved === 1 ? 'bg-[var(--ok-soft)] text-[var(--ok)]' : 'bg-[var(--blue-soft)] text-[var(--blue)]'
                  }`}
                >
                  {post.solved === 1 ? 'Résolue' : 'Question ouverte'}
                </span>
              )}
              {post.pinned === 1 && (
                <span className="rounded-md bg-[var(--gold-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--s7)]">
                  Épinglé
                </span>
              )}
              {sub && <SubjectChip subject={sub} />}
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--ink)] break-words">{post.title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-3)]">
              <Avatar name={post.user_name} size="sm" />
              <span className="font-semibold text-[var(--ink)]">{post.user_name}</span>
              <ClassBadge klass={post.user_klass} />
              <span>· {ago(post.created_at)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleLike('post', post.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--paper-2)] cursor-pointer"
            >
              <Heart className={`h-3.5 w-3.5 ${post.liked ? 'fill-rose-500 text-rose-500' : ''}`} />
              Utile ({post.likes_count})
            </button>
            {isMod && (
              <button
                type="button"
                onClick={togglePin}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--paper-2)] cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5" /> {post.pinned ? 'Désépingler' : 'Épingler'}
              </button>
            )}
            {(isAuthor || isMod) && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Supprimer
              </button>
            )}
          </div>
        </div>

        <MarkdownBody text={post.body} />
        <FileAttachments files={post.files} />
      </article>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold text-[var(--ink)]">
          Réponses ({post.replies?.length || 0})
        </h2>

        {(post.replies || []).map((r) => {
          const isAccepted = post.accepted_reply_id === r.id;
          return (
            <div
              key={r.id}
              className={`estm-card p-4 space-y-2.5 ${isAccepted ? 'ring-2 ring-[var(--ok)]/50' : ''}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                  <Avatar name={r.user_name} size="sm" />
                  <span className="font-bold text-[var(--ink)]">{r.user_name}</span>
                  <ClassBadge klass={r.user_klass} />
                  <span className="text-[var(--ink-3)]">{ago(r.created_at)}</span>
                  {isAccepted && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--ok-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--ok)]">
                      <CheckCircle2 className="h-3 w-3" /> Solution retenue
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleLike('reply', r.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--paper-2)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <Heart className={`h-3 w-3 ${r.liked ? 'fill-rose-500 text-rose-500' : ''}`} /> {r.likes_count}
                  </button>
                  {(isAuthor || isMod) && post.type === 'question' && (
                    <button
                      type="button"
                      onClick={() => acceptReply(r.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-2)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--ok)] hover:text-[var(--ok)] cursor-pointer"
                    >
                      <CheckCircle2 className="h-3 w-3" /> {isAccepted ? 'Retirer' : 'Retenir'}
                    </button>
                  )}
                  {(r.user_id === me.id || isMod) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const prev = post;
                        const nextReplies = (post.replies || []).filter((x) => x.id !== r.id);
                        setPost({
                          ...post,
                          replies: nextReplies,
                          replies_count: nextReplies.length,
                        });
                        try {
                          await apiFetch(`/api/replies/${r.id}`, { method: 'DELETE' });
                        } catch (ex) {
                          setPost(prev);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                      className="text-xs text-[var(--bad)] hover:underline cursor-pointer"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
              <MarkdownBody text={r.body} />
            </div>
          );
        })}

        <form onSubmit={submitReply} className="estm-card p-4 space-y-3">
          <label className="block text-xs font-bold">Proposer une réponse</label>
          <textarea
            className="estm-input min-h-[90px]"
            required
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Explique clairement ou partage un exemple de code (```...```)..."
          />
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {busy ? 'Envoi...' : 'Répondre'}
            </button>
          </div>
        </form>
      </section>

      <ConfirmModal
        open={confirmDelete}
        title="Supprimer cette publication ?"
        message="Cette action est définitive."
        confirmLabel="Supprimer"
        danger
        onConfirm={deletePost}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
