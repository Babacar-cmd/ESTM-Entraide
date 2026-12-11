import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, FolderOpen, MessageSquare, Plus, Send, Trash2 } from 'lucide-react';
import { ago, apiFetch, filesToPayloads, SUBJECT_HEX } from '../../models/apiClient';
import {
  Avatar,
  ClassBadge,
  EmptyState,
  FileAttachments,
  FilePicker,
  MarkdownBody,
  SubjectChip,
} from '../components/UiPrimitives';
import type { AppBootstrap, Message, Post } from '../../models/types';

export function RoomsPage({
  bootstrap,
  initialScope,
  onToast,
}: {
  bootstrap: AppBootstrap;
  initialScope?: string;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const defaultScope = `promo:${bootstrap.space}`;
  const [scope, setScope] = useState(initialScope || defaultScope);
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialScope) setScope(initialScope);
    else setScope(`promo:${bootstrap.space}`);
  }, [initialScope, bootstrap.space]);

  const loadMessages = async () => {
    try {
      const res = await apiFetch<{ items: Message[] }>(`/api/messages?scope=${encodeURIComponent(scope)}`);
      setMessages(res.items);
    } catch {
      // ignore polling error
    }
  };

  useEffect(() => {
    loadMessages();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadMessages();
      }
    }, 12000);
    return () => clearInterval(id);
  }, [scope]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() && files.length === 0) return;
    setSending(true);
    try {
      const payloads = await filesToPayloads(files, 3);
      await apiFetch('/api/messages', {
        method: 'POST',
        body: { scope, body, files: payloads },
      });
      setBody('');
      setFiles([]);
      await loadMessages();
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSending(false);
    }
  };

  const me = bootstrap.user!;
  const isMod = me.role === 'admin' || (me.role === 'manager' && me.level === bootstrap.space);

  return (
    <div className="space-y-3 sm:space-y-4">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--ink)]">Salons de discussion</h1>
        <p className="text-xs sm:text-sm text-[var(--ink-2)]">
          Un salon « Vie de classe » et un salon dédié à chaque matière.
        </p>
      </div>

      {/* Room Switcher */}
      <div className="estm-no-scrollbar -mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => setScope(defaultScope)}
          className={`min-h-[40px] shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
            scope === defaultScope
              ? 'bg-[var(--blue)] text-white'
              : 'estm-card text-[var(--ink-2)] hover:border-[var(--blue)]'
          }`}
        >
          Vie de classe
        </button>
        {bootstrap.subjects.map((s) => {
          const sScope = `sub:${s.id}`;
          const active = scope === sScope;
          const color = SUBJECT_HEX[s.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setScope(sScope)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                active ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)] hover:border-[var(--blue)]'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#fff' : color }}
              />
              {s.name}
              {s.semester ? <span className={active ? 'opacity-80' : 'text-[var(--ink-3)]'}>({s.semester})</span> : null}
            </button>
          );
        })}
      </div>

      {/* Messages Feed */}
      <div className="estm-card flex h-[calc(100dvh-20.5rem-env(safe-area-inset-bottom))] min-h-[290px] sm:h-[calc(100dvh-21.5rem-env(safe-area-inset-bottom))] lg:h-[min(62dvh,600px)] flex-col overflow-hidden">
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {messages.length === 0 ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5" />}
              title="Salon vide pour le moment"
              hint="Envoie le premier message ou partage une fiche de révision."
            />
          ) : (
            messages.map((m) => (
              <div key={m.id} className="flex items-start gap-2.5 group min-w-0">
                <Avatar name={m.user_name} size="sm" />
                <div className="min-w-0 flex-1 estm-card-soft px-3 sm:px-3.5 py-2.5">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-bold text-[var(--ink)]">{m.user_name}</span>
                      <ClassBadge klass={m.user_klass} />
                      <span className="text-[var(--ink-3)]">{ago(m.created_at)}</span>
                    </div>
                    {(m.user_id === me.id || isMod) && (
                      <button
                        type="button"
                        onClick={async () => {
                          const prev = messages;
                          setMessages((cur) => cur.filter((x) => x.id !== m.id));
                          try {
                            await apiFetch(`/api/messages/${m.id}`, { method: 'DELETE' });
                          } catch (ex) {
                            setMessages(prev);
                            onToast((ex as Error).message, 'err');
                          }
                        }}
                        className="shrink-0 p-1 opacity-70 hover:opacity-100 text-[var(--bad)] cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {m.body && <MarkdownBody text={m.body} className="mt-1" />}
                  <FileAttachments files={m.files} />
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendMessage} className="shrink-0 border-t border-[var(--line)] bg-[var(--paper)] p-2.5 sm:p-3 space-y-2">
          <div className="flex gap-2 min-w-0">
            <input
              className="estm-input min-w-0 flex-1"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Écris un message (``` pour du code)..."
            />
            <button
              type="submit"
              disabled={sending}
              aria-label="Envoyer"
              className="estm-btn-primary inline-flex min-h-[42px] items-center justify-center gap-1.5 px-3 sm:px-4 py-2 text-sm cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" /> <span className="hidden sm:inline">Envoyer</span>
            </button>
          </div>
          <FilePicker files={files} onChange={setFiles} max={3} label="Joindre image, vidéo ou PDF" />
        </form>
      </div>
    </div>
  );
}

export function ResourcesPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectId, setSubjectId] = useState('');
  const [showNew, setShowNew] = useState(false);

  const [title, setTitle] = useState('');
  const [sub, setSub] = useState('');
  const [url, setUrl] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type: 'resource' });
      if (subjectId) qs.set('subject_id', subjectId);
      const res = await apiFetch<{ items: Post[] }>(`/api/posts?${qs.toString()}`);
      setItems(res.items);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [bootstrap.space, subjectId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payloads = await filesToPayloads(files, 3);
      await apiFetch('/api/posts', {
        method: 'POST',
        body: {
          type: 'resource',
          title,
          subject_id: sub ? Number(sub) : null,
          url,
          body,
          files: payloads,
        },
      });
      setTitle('');
      setUrl('');
      setBody('');
      setFiles([]);
      setShowNew(false);
      onToast('Ressource partagée avec la promotion.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const me = bootstrap.user!;
  const isMod = me.role === 'admin' || (me.role === 'manager' && me.level === bootstrap.space);
  const subMap = new Map(bootstrap.subjects.map((s) => [s.id, s]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Ressources de cours</h1>
          <p className="text-sm text-[var(--ink-2)]">Cours, annales, fiches PDF et liens utiles par matière.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Partager une ressource
        </button>
      </div>

      {showNew && (
        <form onSubmit={handleAdd} className="estm-card p-5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">Titre</label>
              <input
                className="estm-input"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Annale Réseaux TCP/IP 2025"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Matière</label>
              <select className="estm-input" value={sub} onChange={(e) => setSub(e.target.value)}>
                <option value="">Général</option>
                {bootstrap.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.semester ? ` (${s.semester})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Lien externe (optionnel)</label>
            <input
              className="estm-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Description</label>
            <textarea className="estm-input min-h-[75px]" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <FilePicker files={files} onChange={setFiles} max={3} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={saving} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {saving ? 'Envoi...' : 'Publier'}
            </button>
          </div>
        </form>
      )}

      <div className="estm-no-scrollbar -mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <button
          type="button"
          onClick={() => setSubjectId('')}
          className={`min-h-[36px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
            !subjectId ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
          }`}
        >
          Toutes les matières
        </button>
        {bootstrap.subjects.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSubjectId(String(s.id))}
            className={`min-h-[36px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
              subjectId === String(s.id) ? 'bg-[var(--blue)] text-white' : 'estm-card text-[var(--ink-2)]'
            }`}
          >
            {s.name}{s.semester ? ` (${s.semester})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="estm-card h-40 animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-6 w-6" />}
          title="Aucune ressource partagée"
          hint="Ajoute un cours, un PDF ou un lien utile pour ta promotion."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((r) => (
            <div key={r.id} className="estm-card min-w-0 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  {r.subject_id && subMap.get(r.subject_id) && <SubjectChip subject={subMap.get(r.subject_id)} />}
                  <h3 className="font-display text-base font-bold text-[var(--ink)] break-words">{r.title}</h3>
                </div>
                {(r.user_id === me.id || isMod) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = items;
                      setItems((cur) => cur.filter((x) => x.id !== r.id));
                      try {
                        await apiFetch(`/api/posts/${r.id}`, { method: 'DELETE' });
                      } catch (ex) {
                        setItems(prev);
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="shrink-0 p-1 text-[var(--bad)] hover:opacity-80 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              {r.body && <MarkdownBody text={r.body} />}
              {r.url && /^https?:\/\//i.test(r.url) && (
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-xs font-semibold text-[var(--blue)] hover:underline break-all"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" /> {r.url}
                </a>
              )}
              <FileAttachments files={r.files} />
              <div className="pt-1 text-[11px] text-[var(--ink-3)]">
                Partagé par {r.user_name} · {ago(r.created_at)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
