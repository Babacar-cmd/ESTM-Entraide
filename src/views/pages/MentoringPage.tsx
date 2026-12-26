import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MessagesSquare,
  Plus,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import { ago, apiFetch } from '../../models/apiClient';
import { Avatar, EmptyState, MarkdownBody } from '../components/UiPrimitives';
import type { AppBootstrap, MentoringPerson, MentoringThread } from '../../models/types';

type TabMode = 'received' | 'sent';

export function MentoringPage({
  bootstrap,
  selectedThreadId,
  onRefreshBootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  selectedThreadId?: number | null;
  onRefreshBootstrap?: () => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [loading, setLoading] = useState(true);
  const [myRank, setMyRank] = useState(0);
  const [canAsk, setCanAsk] = useState(false);
  const [canReceive, setCanReceive] = useState(false);
  const [mentors, setMentors] = useState<MentoringPerson[]>([]);
  const [threads, setThreads] = useState<MentoringThread[]>([]);
  const [tab, setTab] = useState<TabMode>('sent');
  const [activeId, setActiveId] = useState<number | null>(selectedThreadId || null);

  // New question form (lower promotion -> specific student of higher promotion)
  const [showNew, setShowNew] = useState(false);
  const [searchMentor, setSearchMentor] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [filiereFilter, setFiliereFilter] = useState('');
  const [selectedMentorId, setSelectedMentorId] = useState<number | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [creating, setCreating] = useState(false);

  // Reply composer
  const [reply, setReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const load = async (targetThreadId?: number | null) => {
    try {
      const res = await apiFetch<{
        my_rank: number;
        can_ask: boolean;
        can_receive: boolean;
        mentors?: MentoringPerson[];
        masters?: MentoringPerson[];
        threads: MentoringThread[];
      }>('/api/mentoring');
      const allMentors = res.mentors || res.masters || [];
      const allThreads = res.threads || [];
      setMyRank(res.my_rank || 0);
      setCanAsk(Boolean(res.can_ask));
      setCanReceive(Boolean(res.can_receive));
      setMentors(allMentors);
      setThreads(allThreads);

      const preferred = targetThreadId ?? selectedThreadId;
      const target = preferred ? allThreads.find((t) => t.id === preferred) : undefined;
      if (target) {
        const nextTab: TabMode = target.role_in_thread === 'mentor' ? 'received' : 'sent';
        setTab(nextTab);
        setActiveId(target.id);
        setShowNew(false);
      } else {
        setTab((prev) => {
          if (res.can_ask && !res.can_receive) return 'sent';
          if (res.can_receive && !res.can_ask) return 'received';
          const hasUnansweredReceived = allThreads.some(
            (t) => t.role_in_thread === 'mentor' && t.last_from === 'licence'
          );
          if (hasUnansweredReceived) return 'received';
          return prev;
        });
        setActiveId((prev) => {
          if (prev && allThreads.some((t) => t.id === prev)) return prev;
          return allThreads[0]?.id ?? null;
        });
      }
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (selectedThreadId) {
      setShowNew(false);
      setActiveId(selectedThreadId);
      void load(selectedThreadId);
    }
  }, [selectedThreadId]);

  const receivedThreads = useMemo(
    () => threads.filter((t) => t.role_in_thread === 'mentor'),
    [threads]
  );
  const sentThreads = useMemo(
    () => threads.filter((t) => t.role_in_thread !== 'mentor'),
    [threads]
  );

  const visibleThreads = canAsk && canReceive
    ? tab === 'received'
      ? receivedThreads
      : sentThreads
    : canReceive
    ? receivedThreads
    : sentThreads;

  const active = useMemo(
    () => visibleThreads.find((t) => t.id === activeId) || visibleThreads[0] || null,
    [visibleThreads, activeId]
  );

  useEffect(() => {
    if (active && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [active?.id, active?.messages.length]);

  useEffect(() => {
    if (!active || (bootstrap.unread_mentoring || 0) <= 0) return;
    let cancelled = false;
    apiFetch<{ ok: boolean; marked: number }>(`/api/mentoring/threads/${active.id}/read`, {
      method: 'POST',
      body: {},
    })
      .then((res) => {
        if (!cancelled && res.marked > 0 && onRefreshBootstrap) {
          void onRefreshBootstrap();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active?.id, bootstrap.unread_mentoring, onRefreshBootstrap]);

  const myPromo = bootstrap.promotions.find((p) => p.code === bootstrap.user?.level);
  const myFiliere = (bootstrap.user?.filiere || myPromo?.filiere || '').toUpperCase();

  const mentorLevels = useMemo(() => {
    const order = ['L2', 'L3', 'M1', 'M2'];
    const found = Array.from(new Set(mentors.map((m) => m.level_label || '').filter(Boolean)));
    return found.sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [mentors]);

  const mentorFilieres = useMemo(() => {
    return Array.from(new Set(mentors.map((m) => m.filiere).filter(Boolean))).sort();
  }, [mentors]);

  const filteredMentors = useMemo(() => {
    const q = searchMentor.trim().toLowerCase();
    return mentors.filter((m) => {
      if (levelFilter && (m.level_label || '') !== levelFilter) return false;
      if (filiereFilter && m.filiere !== filiereFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.promo_name.toLowerCase().includes(q) ||
        m.filiere.toLowerCase().includes(q) ||
        m.klass.toLowerCase().includes(q)
      );
    });
  }, [mentors, searchMentor, levelFilter, filiereFilter]);

  const selectedMentor = useMemo(
    () => mentors.find((m) => m.id === selectedMentorId) || null,
    [mentors, selectedMentorId]
  );

  const createThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (!selectedMentorId) {
      onToast('Sélectionne d’abord un étudiant d’une promotion supérieure.', 'err');
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch<{ ok: boolean; id: number }>('/api/mentoring/threads', {
        method: 'POST',
        body: {
          mentor_user_id: selectedMentorId,
          subject,
          body,
        },
      });
      setSubject('');
      setBody('');
      setSelectedMentorId(null);
      setShowNew(false);
      setTab('sent');
      onToast('Question envoyée : l’étudiant choisi a reçu une notification.');
      await load(res.id);
      if (onRefreshBootstrap) await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setCreating(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !reply.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await apiFetch(`/api/mentoring/threads/${active.id}/reply`, {
        method: 'POST',
        body: { body: reply },
      });
      setReply('');
      const amMentor = active.role_in_thread === 'mentor';
      onToast(
        amMentor
          ? 'Réponse envoyée : l’étudiant a reçu une notification.'
          : 'Message envoyé : l’étudiant a reçu une notification.'
      );
      await load(active.id);
      if (onRefreshBootstrap) await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="estm-card h-24 animate-pulse" />
        <div className="estm-card h-72 animate-pulse" />
      </div>
    );
  }

  if (myRank <= 0) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-extrabold">Mentorat entre promotions</h1>
        <EmptyState
          icon={<MessagesSquare className="h-6 w-6" />}
          title="Espace réservé aux étudiants (L1 à M2)"
          hint="Tout étudiant d’une promotion inférieure peut adresser une question à un étudiant précis d’une promotion supérieure, avec notifications dans les deux sens."
        />
      </div>
    );
  }

  const unansweredReceivedCount = receivedThreads.filter((t) => t.last_from === 'licence').length;
  const unreadAnswerSentCount = sentThreads.filter((t) => t.last_from === 'master').length;

  const title =
    canAsk && !canReceive
      ? 'Demander à un aîné'
      : !canAsk && canReceive
      ? 'Questions reçues'
      : 'Mentorat entre promotions';

  const subtitle =
    canAsk && !canReceive
      ? 'Choisis un étudiant précis d’une promotion supérieure (L2, L3, M1 ou M2) et pose-lui ta question. Il reçoit une notification et tu seras notifié dès sa réponse.'
      : !canAsk && canReceive
      ? 'Réponds aux étudiants des promotions inférieures qui t’ont adressé une question directement. Chaque réponse leur envoie une notification.'
      : 'Pose une question à un étudiant d’une promotion supérieure, et réponds à celles que des promotions inférieures t’adressent directement.';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <MessagesSquare className="h-6 w-6 text-[var(--blue)] shrink-0" />
            {title}
          </h1>
          <p className="text-sm text-[var(--ink-2)]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unansweredReceivedCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--blue-soft)] px-3 py-1.5 text-xs font-bold text-[var(--blue)] tabular-nums">
              <Clock className="h-3.5 w-3.5" />
              {unansweredReceivedCount} à répondre
            </span>
          )}
          {canAsk && (
            <button
              type="button"
              onClick={() => {
                setTab('sent');
                setShowNew((v) => !v);
              }}
              className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm cursor-pointer"
            >
              {showNew ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showNew ? 'Fermer' : 'Poser une question'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs when student can both receive from lower promos and ask higher promos (L2, L3, M1) */}
      {canAsk && canReceive && (
        <div className="flex flex-wrap gap-2 border-b border-[var(--line)] pb-2">
          <button
            type="button"
            onClick={() => {
              setTab('received');
              setShowNew(false);
              setActiveId(receivedThreads[0]?.id ?? null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              tab === 'received'
                ? 'bg-[var(--blue)] text-white'
                : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
            }`}
          >
            Questions reçues ({receivedThreads.length})
            {unansweredReceivedCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  tab === 'received' ? 'bg-white/25 text-white' : 'bg-[var(--blue-soft)] text-[var(--blue)]'
                }`}
              >
                {unansweredReceivedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('sent');
              setActiveId(sentThreads[0]?.id ?? null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
              tab === 'sent'
                ? 'bg-[var(--blue)] text-white'
                : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
            }`}
          >
            Mes questions posées ({sentThreads.length})
            {unreadAnswerSentCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  tab === 'sent' ? 'bg-white/25 text-white' : 'bg-[var(--ok)]/15 text-[var(--ok)]'
                }`}
              >
                {unreadAnswerSentCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* New question form (strictly higher promotion) */}
      {canAsk && showNew && (
        <form onSubmit={createThread} className="estm-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold">Nouvelle question à une promotion supérieure</h2>
              <p className="text-xs text-[var(--ink-3)]">
                Sélectionne un destinataire unique ci-dessous : lui seul recevra ta question et sa notification.
              </p>
            </div>
            {selectedMentor && (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--blue-soft)] px-3 py-1.5 text-xs font-bold text-[var(--blue)]">
                <UserCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Destinataire : {selectedMentor.name} ({selectedMentor.promo_name})
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMentorId(null)}
                  className="ml-1 hover:opacity-70 cursor-pointer"
                  aria-label="Changer de destinataire"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {mentors.length === 0 ? (
            <div className="rounded-xl bg-[var(--paper-2)] p-4 text-sm text-[var(--ink-2)]">
              Aucun étudiant actif d’une promotion supérieure n’est encore inscrit sur la plateforme.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)]" />
                  <input
                    className="estm-input !pl-9"
                    value={searchMentor}
                    onChange={(e) => setSearchMentor(e.target.value)}
                    placeholder="Rechercher un étudiant (nom, promotion, filière...)"
                  />
                </div>
                {mentorLevels.length > 1 && (
                  <select
                    className="estm-input sm:w-44"
                    value={levelFilter}
                    onChange={(e) => setLevelFilter(e.target.value)}
                  >
                    <option value="">Toutes promotions</option>
                    {mentorLevels.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                )}
                {mentorFilieres.length > 1 && (
                  <select
                    className="estm-input sm:w-44"
                    value={filiereFilter}
                    onChange={(e) => setFiliereFilter(e.target.value)}
                  >
                    <option value="">Toutes les filières</option>
                    {mentorFilieres.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-56 overflow-y-auto pr-1">
                {filteredMentors.length === 0 ? (
                  <div className="col-span-full rounded-xl bg-[var(--paper-2)] p-3 text-xs text-[var(--ink-3)]">
                    Aucun étudiant ne correspond à ta recherche.
                  </div>
                ) : (
                  filteredMentors.map((m) => {
                    const isSelected = m.id === selectedMentorId;
                    const sameFiliere = Boolean(myFiliere && m.filiere.toUpperCase() === myFiliere);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMentorId(m.id)}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[var(--blue)] bg-[var(--blue-soft)]'
                            : 'border-[var(--line)] bg-[var(--paper-2)] hover:border-[var(--line-2)]'
                        }`}
                      >
                        <Avatar name={m.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate text-sm font-bold text-[var(--ink)]">{m.name}</span>
                            {isSelected && <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" />}
                          </div>
                          <div className="text-[11px] font-semibold text-[var(--ink-2)] truncate">
                            {m.promo_name}
                            {m.klass ? ` · ${m.klass}` : ''}
                            {sameFiliere ? ' · Même filière' : ''}
                          </div>
                          {m.bio && (
                            <p className="mt-0.5 text-[11px] text-[var(--ink-3)] line-clamp-1">{m.bio}</p>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="space-y-3 border-t border-[var(--line)] pt-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Objet de la question</label>
              <input
                className="estm-input"
                required
                minLength={3}
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex. Conseil sur un module ou projet de l’année..."
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Ta question</label>
              <textarea
                className="estm-input min-h-[100px]"
                required
                minLength={2}
                maxLength={3000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Explique clairement ton besoin ou la difficulté rencontrée..."
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating || !selectedMentorId}
                className="estm-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm cursor-pointer disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {creating ? 'Envoi...' : 'Envoyer la question'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Threads & active conversation */}
      {visibleThreads.length === 0 ? (
        <EmptyState
          icon={<MessagesSquare className="h-6 w-6" />}
          title={
            tab === 'received' && canReceive
              ? 'Aucune question reçue pour l’instant'
              : 'Aucune question envoyée pour l’instant'
          }
          hint={
            tab === 'received' && canReceive
              ? 'Dès qu’un étudiant d’une promotion inférieure t’adressera une question, tu recevras une notification et elle apparaîtra ici.'
              : 'Clique sur « Poser une question » pour choisir un étudiant d’une promotion supérieure et démarrer un échange.'
          }
          action={
            canAsk && (tab === 'sent' || !canReceive) ? (
              <button
                type="button"
                onClick={() => setShowNew(true)}
                className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Poser ma première question
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr] items-start">
          {/* Thread list */}
          <div className="estm-card divide-y divide-[var(--line)] overflow-hidden">
            {visibleThreads.map((t) => {
              const amMentor = t.role_in_thread === 'mentor';
              const other = amMentor ? t.licence_student : t.master_student;
              const isSelected = active?.id === t.id;
              const needsReply = amMentor && t.last_from === 'licence';
              const hasAnswer = !amMentor && t.last_from === 'master';
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveId(t.id);
                    setShowNew(false);
                  }}
                  className={`w-full p-3.5 text-left transition-colors cursor-pointer space-y-1 ${
                    isSelected ? 'bg-[var(--blue-soft)]' : 'hover:bg-[var(--paper-2)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-[var(--ink)]">{t.subject}</div>
                      <div className="truncate text-xs text-[var(--ink-2)]">
                        {amMentor ? `De ${other.name}` : `À ${other.name}`} · {other.promo_name}
                      </div>
                    </div>
                    {needsReply ? (
                      <span className="shrink-0 text-[11px] font-bold text-[var(--blue)]">À répondre</span>
                    ) : hasAnswer ? (
                      <span className="shrink-0 inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--ok)]">
                        <CheckCircle2 className="h-3 w-3" /> Répondu
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] font-semibold text-[var(--ink-3)]">
                        {t.status === 'answered' ? 'Répondu' : 'En attente'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-3)]">
                    <span className="truncate">{t.messages[t.messages.length - 1]?.body || ''}</span>
                    <span className="shrink-0">{ago(t.updated_at)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Conversation panel */}
          {active && (() => {
            const amMentor = active.role_in_thread === 'mentor';
            const other = amMentor ? active.licence_student : active.master_student;
            return (
              <div className="estm-card flex flex-col overflow-hidden min-h-[420px] max-h-[72dvh]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={other.name} size="sm" />
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-base font-bold">{active.subject}</h2>
                      <p className="truncate text-xs text-[var(--ink-2)]">
                        {amMentor
                          ? `Question de : ${other.name} (${other.promo_name}${other.klass ? ` · ${other.klass}` : ''})`
                          : `Destinataire : ${other.name} (${other.promo_name}${other.klass ? ` · ${other.klass}` : ''})`}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-bold ${
                      active.last_from === 'master' ? 'text-[var(--ok)]' : 'text-[var(--blue)]'
                    }`}
                  >
                    {active.last_from === 'master'
                      ? 'Réponse envoyée'
                      : amMentor
                      ? 'En attente de ta réponse'
                      : 'En attente de réponse'}
                  </span>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {active.messages.map((m) => {
                    const isMine = m.user_id === bootstrap.user?.id;
                    const authorPromo =
                      m.from_role === 'master' ? active.master_student.promo_name : active.licence_student.promo_name;
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[90%] sm:max-w-[80%] min-w-0 rounded-2xl px-4 py-3 text-sm break-words ${
                            isMine
                              ? 'bg-[var(--blue)] text-white'
                              : 'bg-[var(--paper-2)] text-[var(--ink)]'
                          }`}
                        >
                          <div
                            className={`mb-1 flex items-center gap-2 text-[11px] font-semibold ${
                              isMine ? 'text-white/80' : 'text-[var(--ink-3)]'
                            }`}
                          >
                            <span>
                              {isMine ? 'Toi' : `${m.author_name}${authorPromo ? ` (${authorPromo})` : ''}`}
                            </span>
                            <span>· {ago(m.created_at)}</span>
                          </div>
                          {isMine ? (
                            <p className="whitespace-pre-wrap">{m.body}</p>
                          ) : (
                            <MarkdownBody text={m.body} />
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                <form onSubmit={sendReply} className="shrink-0 border-t border-[var(--line)] p-3 flex gap-2 min-w-0">
                  <input
                    className="estm-input min-w-0 flex-1"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    maxLength={3000}
                    placeholder={
                      amMentor
                        ? `Répondre à ${other.name.split(' ')[0]}...`
                        : `Ajouter une précision pour ${other.name.split(' ')[0]}...`
                    }
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !reply.trim()}
                    className="estm-btn-primary inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-sm cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">{sendingReply ? 'Envoi...' : 'Envoyer'}</span>
                  </button>
                </form>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
