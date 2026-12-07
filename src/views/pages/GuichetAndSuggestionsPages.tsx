import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  Building2,
  Edit3,
  Lightbulb,
  Plus,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { ago, apiFetch, DESK_LABELS } from '../../models/apiClient';
import { EmptyState, MarkdownBody } from '../components/UiPrimitives';
import type { AppBootstrap, DeskType, GuichetFaq, GuichetThread, SuggestionThread } from '../../models/types';

const STATUS_LABELS: Record<GuichetThread['status'], string> = {
  open: 'Ouvert',
  progress: 'En cours',
  done: 'Clôturé',
};

export function GuichetPage({
  bootstrap,
  selectedThreadId,
  prefill,
  onClearPrefill,
  onToast,
}: {
  bootstrap: AppBootstrap;
  selectedThreadId?: number | null;
  prefill?: { desk?: DeskType; subject?: string; body?: string } | null;
  onClearPrefill?: () => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [tab, setTab] = useState<'threads' | 'faq'>('threads');
  const [threads, setThreads] = useState<GuichetThread[]>([]);
  const [faqs, setFaqs] = useState<GuichetFaq[]>([]);
  const [activeId, setActiveId] = useState<number | null>(selectedThreadId || null);
  const [reply, setReply] = useState('');

  // New thread
  const [showNew, setShowNew] = useState(Boolean(prefill));
  const [desk, setDesk] = useState<DeskType>(prefill?.desk || 'accueil');
  const [subject, setSubject] = useState(prefill?.subject || '');
  const [body, setBody] = useState(prefill?.body || '');

  // New FAQ
  const [showNewFaq, setShowNewFaq] = useState(false);
  const [faqDesk, setFaqDesk] = useState<DeskType>('accueil');
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');
  const [creatingThread, setCreatingThread] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [creatingFaq, setCreatingFaq] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ threads: GuichetThread[]; faqs: GuichetFaq[] }>('/api/guichet');
      setThreads(res.threads);
      setFaqs(res.faqs);
      if (selectedThreadId && res.threads.some((t) => t.id === selectedThreadId)) {
        setActiveId(selectedThreadId);
      } else if (!activeId && res.threads[0]) {
        setActiveId(res.threads[0].id);
      }
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (selectedThreadId) {
      setTab('threads');
      setActiveId(selectedThreadId);
    }
  }, [selectedThreadId]);

  useEffect(() => {
    if (prefill) {
      setTab('threads');
      setShowNew(true);
      if (prefill.desk) setDesk(prefill.desk);
      if (prefill.subject) setSubject(prefill.subject);
      if (prefill.body) setBody(prefill.body);
      onClearPrefill?.();
    }
  }, [prefill]);

  const me = bootstrap.user!;
  const isStaffSide = me.role === 'admin' || (me.role === 'staff' && me.staff_ok === 1);
  const active = threads.find((t) => t.id === activeId) || threads[0] || null;

  const createThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingThread) return;
    setCreatingThread(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/guichet/threads', {
        method: 'POST',
        body: { desk, subject, body },
      });
      setShowNew(false);
      setSubject('');
      setBody('');
      onToast('Demande envoyée au guichet.');
      await load();
      setActiveId(res.id);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setCreatingThread(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !reply.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await apiFetch(`/api/guichet/threads/${active.id}/reply`, { method: 'POST', body: { body: reply } });
      setReply('');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSendingReply(false);
    }
  };

  const createFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingFaq) return;
    setCreatingFaq(true);
    try {
      await apiFetch('/api/guichet/faq', {
        method: 'POST',
        body: { desk: faqDesk, question: faqQ, answer: faqA },
      });
      setFaqQ('');
      setFaqA('');
      setShowNewFaq(false);
      onToast('Entrée FAQ ajoutée.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setCreatingFaq(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Guichet ESTM</h1>
          <p className="text-sm text-[var(--ink-2)]">
            Échanges privés avec Accueil & orientation ou Communication, plus la FAQ officielle.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-[var(--paper-2)] p-1">
            <button
              type="button"
              onClick={() => setTab('threads')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'threads' ? 'bg-[var(--paper)] text-[var(--blue)] shadow-xs' : 'text-[var(--ink-2)]'
              }`}
            >
              Demandes ({threads.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('faq')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'faq' ? 'bg-[var(--paper)] text-[var(--blue)] shadow-xs' : 'text-[var(--ink-2)]'
              }`}
            >
              FAQ ({faqs.filter((f) => f.deleted_at === 0).length})
            </button>
          </div>
          {!isStaffSide && tab === 'threads' && (
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="estm-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> Nouvelle demande
            </button>
          )}
          {isStaffSide && tab === 'faq' && (
            <button
              type="button"
              onClick={() => setShowNewFaq((v) => !v)}
              className="estm-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> Ajouter à la FAQ
            </button>
          )}
        </div>
      </div>

      {showNew && tab === 'threads' && !isStaffSide && (
        <form onSubmit={createThread} className="estm-card p-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">Guichet</label>
              <select className="estm-input" value={desk} onChange={(e) => setDesk(e.target.value as DeskType)}>
                {Object.entries(DESK_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Objet</label>
              <input
                className="estm-input"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex. Attestation d'inscription / Relayer un événement"
              />
            </div>
          </div>
          <textarea
            className="estm-input min-h-[90px]"
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Explique ta demande..."
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-semibold cursor-pointer">
              Annuler
            </button>
            <button type="submit" disabled={creatingThread} className="estm-btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-60">
              {creatingThread ? 'Envoi...' : 'Envoyer'}
            </button>
          </div>
        </form>
      )}

      {tab === 'threads' ? (
        threads.length === 0 ? (
          <EmptyState
            icon={<Building2 className="h-6 w-6" />}
            title="Aucune demande en cours"
            hint={isStaffSide ? 'Les messages des étudiants apparaîtront ici.' : 'Pose une question privée à Accueil ou Communication.'}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-4 min-w-0 max-h-[260px] lg:max-h-[600px] overflow-y-auto space-y-2 pr-0.5">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveId(t.id)}
                  className={`estm-card w-full p-3.5 text-left cursor-pointer transition-colors ${
                    active?.id === t.id ? 'border-[var(--blue)] ring-1 ring-[var(--blue)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[var(--blue)] truncate">{DESK_LABELS[t.desk]}</span>
                    <span className="shrink-0 rounded bg-[var(--paper-2)] px-2 py-0.5 font-semibold">
                      {STATUS_LABELS[t.status]}
                    </span>
                  </div>
                  <div className="mt-1 font-bold text-sm truncate">{t.subject}</div>
                  <div className="mt-1 text-xs text-[var(--ink-3)] truncate">
                    {t.student_name} · {ago(t.updated_at)}
                  </div>
                </button>
              ))}
            </div>

            {active && (
              <div className="lg:col-span-8 min-w-0 estm-card flex flex-col overflow-hidden">
                <div className="border-b border-[var(--line)] p-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold break-words">{active.subject}</h2>
                    <p className="text-xs text-[var(--ink-3)]">
                      {active.student_name} · {DESK_LABELS[active.desk]}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      className="estm-input !w-auto !py-1 !text-xs"
                      value={active.status}
                      onChange={async (e) => {
                        const nextStatus = e.target.value as GuichetThread['status'];
                        const prev = threads;
                        setThreads((cur) =>
                          cur.map((t) => (t.id === active.id ? { ...t, status: nextStatus } : t))
                        );
                        try {
                          await apiFetch(`/api/guichet/threads/${active.id}/status`, {
                            method: 'POST',
                            body: { status: nextStatus },
                          });
                        } catch (ex) {
                          setThreads(prev);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                    >
                      <option value="open">Ouvert</option>
                      {isStaffSide && <option value="progress">En cours</option>}
                      <option value="done">Clôturé</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        const prev = threads;
                        const prevActive = activeId;
                        setThreads((cur) => cur.filter((t) => t.id !== active.id));
                        setActiveId(null);
                        try {
                          await apiFetch(`/api/guichet/threads/${active.id}`, { method: 'DELETE' });
                        } catch (ex) {
                          setThreads(prev);
                          setActiveId(prevActive);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                      className="rounded-lg p-1.5 text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                      title="Masquer de ma liste"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-3 p-3.5 sm:p-4 max-h-[min(420px,55dvh)] overflow-y-auto">
                  {(active.messages || []).map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.from_staff ? 'items-start' : 'items-end'}`}
                    >
                      <div
                        className={`max-w-[88%] sm:max-w-[85%] rounded-2xl px-3.5 sm:px-4 py-2.5 text-sm break-words ${
                          m.cancelled_at > 0
                            ? 'border border-dashed border-[var(--line-2)] opacity-60'
                            : m.from_staff
                              ? 'bg-[var(--paper-2)] text-[var(--ink)]'
                              : 'bg-[var(--blue)] text-white'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-3 text-[11px] opacity-80">
                          <span className="font-bold">{m.author_name}</span>
                          <span>{ago(m.created_at)}</span>
                        </div>
                        {m.cancelled_at > 0 ? (
                          <p className="italic text-xs">Message annulé ({m.body})</p>
                        ) : (
                          <p className="whitespace-pre-wrap">{m.body}</p>
                        )}
                        {m.user_id === me.id && m.cancelled_at === 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const prev = threads;
                              const now = Math.floor(Date.now() / 1000);
                              setThreads((cur) =>
                                cur.map((t) =>
                                  t.id === active.id
                                    ? {
                                        ...t,
                                        messages: (t.messages || []).map((msg) =>
                                          msg.id === m.id ? { ...msg, cancelled_at: now } : msg
                                        ),
                                      }
                                    : t
                                )
                              );
                              try {
                                await apiFetch(`/api/guichet/msgs/${m.id}/cancel`, { method: 'POST' });
                              } catch (ex) {
                                setThreads(prev);
                                onToast((ex as Error).message, 'err');
                              }
                            }}
                            className="mt-1 text-[10px] underline opacity-80 cursor-pointer"
                          >
                            Annuler ce message
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <form onSubmit={sendReply} className="shrink-0 border-t border-[var(--line)] p-3 flex gap-2 min-w-0">
                  <input
                    className="estm-input min-w-0 flex-1"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Répondre..."
                  />
                  <button type="submit" disabled={sendingReply} className="estm-btn-primary shrink-0 px-4 py-2 text-sm cursor-pointer disabled:opacity-60">
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {showNewFaq && isStaffSide && (
            <form onSubmit={createFaq} className="estm-card p-5 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <select className="estm-input" value={faqDesk} onChange={(e) => setFaqDesk(e.target.value as DeskType)}>
                  {Object.entries(DESK_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  className="estm-input sm:col-span-2"
                  required
                  value={faqQ}
                  onChange={(e) => setFaqQ(e.target.value)}
                  placeholder="Question fréquente"
                />
              </div>
              <textarea
                className="estm-input min-h-[80px]"
                required
                value={faqA}
                onChange={(e) => setFaqA(e.target.value)}
                placeholder="Réponse officielle..."
              />
              <button type="submit" disabled={creatingFaq} className="estm-btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-60">
                {creatingFaq ? 'Enregistrement...' : 'Enregistrer dans la FAQ'}
              </button>
            </form>
          )}

          {faqs.length === 0 ? (
            <EmptyState icon={<BookOpen className="h-6 w-6" />} title="FAQ vide" />
          ) : (
            <div className="space-y-3">
              {faqs.map((f) => (
                <div key={f.id} className={`estm-card p-4 space-y-2 ${f.deleted_at ? 'opacity-60' : ''}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-[var(--blue-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--blue)]">
                      {DESK_LABELS[f.desk]}
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      {me.role === 'admin' && f.deleted_at > 0 ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const prev = faqs;
                            setFaqs((cur) => cur.map((x) => (x.id === f.id ? { ...x, deleted_at: 0 } : x)));
                            try {
                              await apiFetch(`/api/guichet/faq/${f.id}?action=restore`, { method: 'DELETE' });
                            } catch (ex) {
                              setFaqs(prev);
                              onToast((ex as Error).message, 'err');
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[var(--ok)] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Restaurer
                        </button>
                      ) : (
                        (me.role === 'admin' || f.author_id === me.id) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const prev = faqs;
                              setFaqs((cur) => cur.filter((x) => x.id !== f.id));
                              try {
                                await apiFetch(`/api/guichet/faq/${f.id}`, { method: 'DELETE' });
                              } catch (ex) {
                                setFaqs(prev);
                                onToast((ex as Error).message, 'err');
                              }
                            }}
                            className="text-[var(--bad)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <h3 className="font-display text-base font-bold">{f.question}</h3>
                  <MarkdownBody text={f.answer} />
                  {f.history && f.history.length > 0 && (
                    <div className="text-[11px] text-[var(--ink-3)] flex items-center gap-1">
                      <Edit3 className="h-3 w-3" /> {f.history.length} modification(s) enregistrée(s)
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SuggestionsPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [threads, setThreads] = useState<SuggestionThread[]>([]);
  const [selectedOwner, setSelectedOwner] = useState<number | null>(null);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ threads: SuggestionThread[] }>('/api/suggestions');
      setThreads(res.threads);
      if (!selectedOwner && res.threads[0]) setSelectedOwner(res.threads[0].owner_id);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const me = bootstrap.user!;
  const active = threads.find((t) => t.owner_id === selectedOwner) || threads[0] || null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || sending) return;
    setSending(true);
    try {
      await apiFetch('/api/suggestions', {
        method: 'POST',
        body: { body, owner_id: active?.owner_id || me.id },
      });
      setBody('');
      onToast('Message envoyé.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Boîte à suggestions</h1>
        <p className="text-sm text-[var(--ink-2)]">
          Écris directement à l’administrateur pour proposer une idée ou signaler un souci.
        </p>
      </div>

      {threads.length === 0 ? (
        <EmptyState icon={<Lightbulb className="h-6 w-6" />} title="Aucune suggestion pour le moment" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {me.role === 'admin' && (
            <div className="lg:col-span-4 min-w-0 max-h-[240px] lg:max-h-[580px] overflow-y-auto space-y-2 pr-0.5">
              {threads.map((t) => (
                <button
                  key={t.owner_id}
                  type="button"
                  onClick={() => setSelectedOwner(t.owner_id)}
                  className={`estm-card w-full p-3.5 text-left cursor-pointer ${
                    active?.owner_id === t.owner_id ? 'border-[var(--blue)] ring-1 ring-[var(--blue)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold truncate">{t.owner_name}</span>
                    {t.unseen_count > 0 && (
                      <span className="shrink-0 rounded-full bg-[var(--blue)] px-2 py-0.5 text-[10px] font-bold text-white">
                        {t.unseen_count}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--ink-3)] truncate">
                    {t.owner_level} {t.owner_klass} {t.archived ? '· Archivée' : ''}
                  </div>
                </button>
              ))}
            </div>
          )}

          {active && (
            <div className={`${me.role === 'admin' ? 'lg:col-span-8' : 'lg:col-span-12'} min-w-0 estm-card flex flex-col overflow-hidden`}>
              <div className="border-b border-[var(--line)] p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm min-w-0 truncate">
                  {me.role === 'admin' ? `${active.owner_name} (${active.owner_level})` : 'Discussion avec l’administration'}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {me.role === 'admin' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const prev = threads;
                        setThreads((cur) =>
                          cur.map((t) =>
                            t.owner_id === active.owner_id ? { ...t, archived: !t.archived } : t
                          )
                        );
                        try {
                          await apiFetch('/api/suggestions/archive', {
                            method: 'POST',
                            body: { owner_id: active.owner_id },
                          });
                        } catch (ex) {
                          setThreads(prev);
                          onToast((ex as Error).message, 'err');
                        }
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--paper-2)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" /> {active.archived ? 'Désarchiver' : 'Archiver'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const prev = threads;
                      setThreads((cur) =>
                        cur.map((t) =>
                          t.owner_id === active.owner_id ? { ...t, messages: [] } : t
                        )
                      );
                      try {
                        await apiFetch('/api/suggestions/clear', {
                          method: 'POST',
                          body: { owner_id: active.owner_id },
                        });
                      } catch (ex) {
                        setThreads(prev);
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="min-h-[34px] rounded-lg bg-[var(--paper-2)] px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    Effacer la vue
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 p-3.5 sm:p-4 max-h-[min(380px,52dvh)] overflow-y-auto">
                {active.messages.length === 0 ? (
                  <p className="text-sm text-[var(--ink-3)]">Écris ton premier message ci-dessous.</p>
                ) : (
                  active.messages.map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.from_admin ? 'items-start' : 'items-end'}`}>
                      <div
                        className={`max-w-[88%] sm:max-w-[85%] rounded-2xl px-3.5 sm:px-4 py-2.5 text-sm break-words ${
                          m.from_admin ? 'bg-[var(--paper-2)]' : 'bg-[var(--blue)] text-white'
                        }`}
                      >
                        <div className="mb-0.5 text-[10px] opacity-75">{ago(m.created_at)}</div>
                        <p className="whitespace-pre-wrap">{m.cancelled_at ? '(Message annulé)' : m.body}</p>
                        {((me.role === 'admin' && m.from_admin === 1) || (me.role !== 'admin' && m.from_admin === 0)) &&
                          !m.cancelled_at && (
                            <button
                              type="button"
                              onClick={async () => {
                                const prev = threads;
                                const now = Math.floor(Date.now() / 1000);
                                setThreads((cur) =>
                                  cur.map((t) =>
                                    t.owner_id === active.owner_id
                                      ? {
                                          ...t,
                                          messages: t.messages.map((msg) =>
                                            msg.id === m.id ? { ...msg, cancelled_at: now } : msg
                                          ),
                                        }
                                      : t
                                  )
                                );
                                try {
                                  await apiFetch(`/api/suggestions/${m.id}/cancel`, { method: 'POST' });
                                } catch (ex) {
                                  setThreads(prev);
                                  onToast((ex as Error).message, 'err');
                                }
                              }}
                              className="mt-1 text-[10px] underline opacity-80 cursor-pointer"
                            >
                              Annuler
                            </button>
                          )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={send} className="shrink-0 border-t border-[var(--line)] p-3 flex gap-2 min-w-0">
                <input
                  className="estm-input min-w-0 flex-1"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Écrire une suggestion ou une réponse..."
                />
                <button type="submit" disabled={sending} className="estm-btn-primary shrink-0 px-4 py-2 text-sm cursor-pointer disabled:opacity-60">
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
