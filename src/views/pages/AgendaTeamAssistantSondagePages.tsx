import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Download,
  FolderOpen,
  HelpCircle,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, frDateTime, SUBJECT_HEX } from '../../models/apiClient';
import { EmptyState, MarkdownBody } from '../components/UiPrimitives';
import type { AgendaEvent, AiChatMessage, AppBootstrap, TeamTask, User } from '../../models/types';

export function AgendaPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [upcoming, setUpcoming] = useState<AgendaEvent[]>([]);
  const [past, setPast] = useState<AgendaEvent[]>([]);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState('');
  const [hour, setHour] = useState('10:00');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ upcoming: AgendaEvent[]; past: AgendaEvent[] }>('/api/agenda');
      setUpcoming(res.upcoming);
      setPast(res.past);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const me = bootstrap.user!;
  const canEdit = me.role === 'admin' || (me.role === 'staff' && me.staff_ok === 1);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiFetch('/api/agenda', { method: 'POST', body: { title, day, hour, place, note } });
      setTitle('');
      setDay('');
      setPlace('');
      setNote('');
      onToast('Événement ajouté.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Agenda de l’ESTM</h1>
        <p className="text-sm text-[var(--ink-2)]">Événements, conférences, soutenances et permanences.</p>
      </div>

      {canEdit && (
        <form onSubmit={add} className="estm-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Ajouter un rendez-vous</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <input className="estm-input sm:col-span-2" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre" />
            <input type="date" className="estm-input" required value={day} onChange={(e) => setDay(e.target.value)} />
            <input type="time" className="estm-input" value={hour} onChange={(e) => setHour(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="estm-input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Lieu (ex. Amphi A)" />
            <input className="estm-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Précisions..." />
          </div>
          <button type="submit" disabled={saving} className="estm-btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm cursor-pointer disabled:opacity-60">
            <Plus className="h-4 w-4" /> {saving ? 'Publication...' : 'Publier à l’agenda'}
          </button>
        </form>
      )}

      {upcoming.length === 0 ? (
        <EmptyState icon={<Calendar className="h-6 w-6" />} title="Aucun événement à venir" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {upcoming.map((ev) => (
            <div key={ev.id} className="estm-card min-w-0 p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-bold text-[var(--blue)]">{frDateTime(ev.starts_at)}</div>
                <h3 className="font-display text-base font-bold break-words">{ev.title}</h3>
                {ev.place && <div className="text-xs font-semibold text-[var(--ink-2)]">{ev.place}</div>}
                {ev.note && <p className="text-xs text-[var(--ink-3)] break-words">{ev.note}</p>}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={async () => {
                    const prev = upcoming;
                    setUpcoming((cur) => cur.filter((x) => x.id !== ev.id));
                    try {
                      await apiFetch(`/api/agenda/${ev.id}`, { method: 'DELETE' });
                    } catch (ex) {
                      setUpcoming(prev);
                      onToast((ex as Error).message, 'err');
                    }
                  }}
                  className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {past.length > 0 && (
        <div className="space-y-2 pt-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-3)]">Événements passés</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {past.map((ev) => (
              <div key={ev.id} className="estm-card-soft min-w-0 p-3 opacity-75 text-xs break-words">
                <strong>{ev.title}</strong> · {frDateTime(ev.starts_at)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function TeamPage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [tasks, setTasks] = useState<TeamTask[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState('0');
  const [due, setDue] = useState('');
  const [addingTask, setAddingTask] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ tasks: TeamTask[]; members: User[] }>('/api/team');
      setTasks(res.tasks);
      setMembers(res.members);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingTask) return;
    setAddingTask(true);
    try {
      await apiFetch('/api/team', {
        method: 'POST',
        body: { title, note, assignee_id: Number(assignee), due },
      });
      setTitle('');
      setNote('');
      setDue('');
      onToast('Tâche créée.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setAddingTask(false);
    }
  };

  const me = bootstrap.user!;
  const cols: Array<{ key: TeamTask['status']; label: string }> = [
    { key: 'todo', label: 'À faire' },
    { key: 'doing', label: 'En cours' },
    { key: 'done', label: 'Terminé' },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold">Équipe</h1>
        <p className="text-sm text-[var(--ink-2)]">Coordination interne de l’administration et des pôles.</p>
      </div>

      <form onSubmit={addTask} className="estm-card p-5 space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <input className="estm-input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nouvelle tâche..." />
          <select className="estm-input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="0">Toute l’équipe</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input type="date" className="estm-input" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
        <div className="flex flex-col min-[420px]:flex-row gap-2 min-w-0">
          <input className="estm-input min-w-0 flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note optionnelle..." />
          <button type="submit" disabled={addingTask} className="estm-btn-primary shrink-0 min-h-[42px] px-5 py-2 text-sm cursor-pointer disabled:opacity-60">
            {addingTask ? 'Ajout...' : 'Ajouter'}
          </button>
        </div>
      </form>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cols.map((col) => {
          const list = tasks.filter((t) => t.status === col.key);
          return (
            <div key={col.key} className="estm-card min-w-0 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 font-display text-sm font-bold">
                  <CheckSquare className="h-4 w-4 text-[var(--blue)]" /> {col.label}
                </h2>
                <span className="font-mono text-xs font-bold text-[var(--ink-3)] tabular-nums">{list.length}</span>
              </div>
              <div className="space-y-2.5">
                {list.map((t) => (
                  <div key={t.id} className="estm-card-soft min-w-0 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold min-w-0 break-words">{t.title}</div>
                      {(me.role === 'admin' || t.author_id === me.id) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const prev = tasks;
                            setTasks((cur) => cur.filter((x) => x.id !== t.id));
                            try {
                              await apiFetch(`/api/team/${t.id}`, { method: 'DELETE' });
                            } catch (ex) {
                              setTasks(prev);
                              onToast((ex as Error).message, 'err');
                            }
                          }}
                          className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {t.note && <p className="text-xs text-[var(--ink-2)] break-words">{t.note}</p>}
                    <div className="text-[11px] text-[var(--ink-3)]">
                      {t.assignee_name} {t.due ? `· ${t.due}` : ''}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cols
                        .filter((c) => c.key !== col.key)
                        .map((c) => (
                          <button
                            key={c.key}
                            type="button"
                            onClick={async () => {
                              const prev = tasks;
                              setTasks((cur) =>
                                cur.map((x) => (x.id === t.id ? { ...x, status: c.key } : x))
                              );
                              try {
                                await apiFetch(`/api/team/${t.id}`, {
                                  method: 'PATCH',
                                  body: { status: c.key },
                                });
                              } catch (ex) {
                                setTasks(prev);
                                onToast((ex as Error).message, 'err');
                              }
                            }}
                            className="min-h-[32px] rounded-lg bg-[var(--paper)] px-2.5 py-1 text-[10px] font-bold text-[var(--blue)] cursor-pointer"
                          >
                            → {c.label}
                          </button>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AssistantPage({
  bootstrap,
  onNavigateUrl,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onNavigateUrl?: (url: string) => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [history, setHistory] = useState<AiChatMessage[]>([]);
  const [used, setUsed] = useState(0);
  const [limit, setLimit] = useState(15);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ history: AiChatMessage[]; used: number; limit: number }>('/api/assistant');
      setHistory(res.history);
      setUsed(res.used);
      setLimit(res.limit);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    try {
      await apiFetch('/api/assistant', { method: 'POST', body: { question } });
      setQuestion('');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setAsking(false);
    }
  };

  const lastUserQuestion = [...history].reverse().find((h) => h.role === 'user')?.body || '';
  const openUrl = (url: string) => {
    if (onNavigateUrl) onNavigateUrl(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Bot className="h-6 w-6 text-[var(--blue)] shrink-0" /> Assistant ESTM
          </h1>
          <p className="text-sm text-[var(--ink-2)]">
            Classe ta question par matière, retrouve les questions déjà résolues et ressources de ta promotion, et te guide avec une piste sourcée sans donner la solution complète d’un exercice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="rounded-xl bg-[var(--paper-2)] px-3 py-1.5 font-mono text-xs font-bold tabular-nums">
            {used} / {limit} aujourd’hui
          </span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                const prev = history;
                setHistory([]);
                try {
                  await apiFetch('/api/assistant', { method: 'DELETE' });
                } catch (ex) {
                  setHistory(prev);
                  onToast((ex as Error).message, 'err');
                }
              }}
              className="min-h-[34px] rounded-xl border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Effacer
            </button>
          )}
        </div>
      </div>

      <div className="estm-card flex h-[calc(100dvh-22.5rem-env(safe-area-inset-bottom))] min-h-[320px] lg:h-[min(62dvh,620px)] flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
          {history.length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                icon={<Sparkles className="h-6 w-6" />}
                title="Pose ta question de cours ou d’exercice"
                hint="Je l’associe à sa matière, je cherche les questions résolues et ressources de ta promotion, et je te propose une piste sourcée sans te mâcher la solution."
              />
              {bootstrap.subjects.length > 0 && !bootstrap.lean_view && (
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    `Par où commencer pour réviser ${bootstrap.subjects[0].name} ?`,
                    'As-tu une ressource ou question résolue pour mon TP ?',
                    'Quelle méthode utiliser pour démarrer mon exercice ?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setQuestion(prompt)}
                      className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            history.map((m) => {
              const meta = m.meta;
              const subj = meta?.classified_subject;
              const subjColor = subj ? SUBJECT_HEX[subj.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0] : '';
              const solvedList = meta?.solved_questions || [];
              const resList = meta?.resources || [];
              const sourcesList = meta?.sources || [];

              return (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[92%] sm:max-w-[85%] min-w-0 rounded-2xl px-3.5 sm:px-4 py-3 text-sm break-words ${
                      m.role === 'user'
                        ? 'bg-[var(--blue)] text-white'
                        : 'bg-[var(--paper-2)] text-[var(--ink)] space-y-3'
                    }`}
                  >
                    {m.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    ) : (
                      <>
                        {/* Classification header */}
                        {(subj || meta?.is_exercise_guidance || meta?.is_unknown) && (
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-[var(--line)] pb-2 text-xs">
                            {subj && (
                              <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: subjColor }}>
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: subjColor }}
                                  aria-hidden="true"
                                />
                                <span>
                                  Matière : {subj.name}
                                  {subj.semester ? ` (${subj.semester})` : ''}
                                </span>
                              </span>
                            )}
                            {meta?.is_exercise_guidance && (
                              <span className="text-[11px] font-semibold text-[var(--ink-3)]">
                                · Piste guidée (sans solution complète)
                              </span>
                            )}
                            {meta?.is_unknown && (
                              <span className="text-[11px] font-semibold text-[var(--s7)]">
                                · Source insuffisante
                              </span>
                            )}
                          </div>
                        )}

                        <MarkdownBody text={m.body} />

                        {/* Solved questions proposed */}
                        {solvedList.length > 0 && (
                          <div className="space-y-1.5 border-t border-[var(--line)] pt-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ok)]">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              Questions déjà résolues de la promotion
                            </div>
                            <div className="space-y-1">
                              {solvedList.map((q) => (
                                <button
                                  key={q.id}
                                  type="button"
                                  onClick={() => openUrl(q.url)}
                                  className="flex w-full items-start justify-between gap-2 rounded-xl bg-[var(--paper)] px-3 py-2 text-left hover:text-[var(--blue)] transition-colors cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--ink)] truncate">{q.title}</div>
                                    {q.excerpt && (
                                      <p className="mt-0.5 text-[11px] text-[var(--ink-3)] line-clamp-1">{q.excerpt}</p>
                                    )}
                                  </div>
                                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Resources proposed */}
                        {resList.length > 0 && (
                          <div className="space-y-1.5 border-t border-[var(--line)] pt-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--blue)]">
                              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                              Ressources de la promotion
                            </div>
                            <div className="space-y-1">
                              {resList.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => openUrl(r.url)}
                                  className="flex w-full items-start justify-between gap-2 rounded-xl bg-[var(--paper)] px-3 py-2 text-left hover:text-[var(--blue)] transition-colors cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-[var(--ink)] truncate">{r.title}</div>
                                    {(r.file_names.length > 0 || r.excerpt) && (
                                      <p className="mt-0.5 text-[11px] text-[var(--ink-3)] line-clamp-1">
                                        {r.file_names.length > 0 ? r.file_names.join(', ') : r.excerpt}
                                      </p>
                                    )}
                                  </div>
                                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Explicit sources cited */}
                        {sourcesList.length > 0 && (
                          <div className="border-t border-[var(--line)] pt-2 text-[11px] text-[var(--ink-3)] space-y-1">
                            <span className="font-semibold">Sources citées : </span>
                            {sourcesList.map((src, i) => (
                              <React.Fragment key={`${src.label}-${i}`}>
                                {i > 0 && <span aria-hidden="true"> · </span>}
                                {src.ref_url && onNavigateUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => openUrl(src.ref_url!)}
                                    className="underline decoration-[var(--line-2)] underline-offset-2 hover:text-[var(--blue)] cursor-pointer text-left"
                                  >
                                    {src.label}
                                  </button>
                                ) : (
                                  <span>{src.label}</span>
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        )}

                        {/* When unknown, direct shortcut to Entraide */}
                        {meta?.is_unknown && !bootstrap.lean_view && onNavigateUrl && (
                          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                            <button
                              type="button"
                              onClick={() => openUrl('/?page=help')}
                              className="inline-flex items-center gap-1 font-bold text-[var(--blue)] hover:underline cursor-pointer"
                            >
                              <HelpCircle className="h-3.5 w-3.5" /> Poser la question dans Entraide
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 border-t border-[var(--line)] p-2.5 sm:p-3 space-y-2">
          {lastUserQuestion && onNavigateUrl && !bootstrap.lean_view && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--paper-2)] px-3 py-2 text-xs">
              <span className="text-[var(--ink-2)]">Besoin de l’aide de ta promotion ?</span>
              <button
                type="button"
                onClick={() => openUrl('/?page=help')}
                className="font-bold text-[var(--blue)] hover:underline cursor-pointer"
              >
                Poser la question dans Entraide →
              </button>
            </div>
          )}

          <form onSubmit={ask} className="flex gap-2 min-w-0">
            <input
              className="estm-input min-w-0 flex-1"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Pose une question sur un cours ou un exercice de ta promotion..."
            />
            <button type="submit" disabled={asking} className="estm-btn-primary shrink-0 px-4 py-2 text-sm cursor-pointer disabled:opacity-60">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

const SURVEY_QUESTIONS = [
  ['q1', 'La plateforme est facile à prendre en main'],
  ['q2', 'Les rubriques (Entraide, Salons, Groupes) répondent à mes besoins'],
  ['q3', 'Le Guichet ESTM facilite le contact avec les responsables'],
  ['q4', 'Le Journal et l’Agenda me tiennent bien informé(e)'],
  ['q5', 'Le Vote Numérique inspire confiance'],
  ['q6', 'L’application fonctionne bien sur mon téléphone'],
  ['q7', 'Je recommande ESTM Entraide aux autres étudiants'],
  ['q8', 'Satisfaction globale sur l’expérience'],
] as const;

export function SondagePage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [open, setOpen] = useState(true);
  const [totalStudents, setTotalStudents] = useState(0);
  const [responses, setResponses] = useState<Array<{ promo: string; answers: Record<string, unknown> }>>([]);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{
        open: boolean;
        total_students: number;
        responses: Array<{ promo: string; answers: Record<string, unknown> }>;
        mine: Record<string, unknown> | null;
      }>('/api/sondage');
      setOpen(res.open);
      setTotalStudents(res.total_students);
      setResponses(res.responses || []);
      if (res.mine) {
        const next: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(res.mine)) {
          if (k === 'comment') setComment(String(v || ''));
          else if (typeof v === 'number' || typeof v === 'string') next[k] = v;
        }
        setAnswers(next);
      }
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const me = bootstrap.user!;
  const isAdmin = me.role === 'admin';

  const submitSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/sondage', { method: 'POST', body: { answers: { ...answers, comment } } });
      onToast('Merci ! Tes réponses ont été enregistrées.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const headers = ['Promo', ...SURVEY_QUESTIONS.map(([k]) => k), 'comment'];
    const rows = [
      headers,
      ...responses.map((r) => [r.promo, ...SURVEY_QUESTIONS.map(([k]) => String(r.answers[k] ?? '')), String(r.answers.comment ?? '')]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sondage-estm.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (isAdmin) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold">Questionnaire — Résultats</h1>
            <p className="text-sm text-[var(--ink-2)] tabular-nums">
              {responses.length} réponse(s) sur {totalStudents} étudiant(s)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                const prevOpen = open;
                setOpen(!prevOpen);
                try {
                  await apiFetch('/api/sondage', { method: 'POST', body: { action: 'toggle' } });
                } catch (ex) {
                  setOpen(prevOpen);
                  onToast((ex as Error).message, 'err');
                }
              }}
              className="min-h-[38px] rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-bold cursor-pointer"
            >
              {open ? 'Fermer le questionnaire' : 'Rouvrir le questionnaire'}
            </button>
            <button
              type="button"
              onClick={exportCsv}
              className="estm-btn-primary inline-flex min-h-[38px] items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Exporter CSV
            </button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {SURVEY_QUESTIONS.map(([k, label]) => {
            const vals = responses.map((r) => Number(r.answers[k] || 0)).filter((n) => n >= 1 && n <= 5);
            const avg = vals.length > 0 ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : '—';
            return (
              <div key={k} className="estm-card min-w-0 p-4 flex items-center justify-between gap-3">
                <div className="text-sm font-semibold min-w-0 break-words">{label}</div>
                <div className="shrink-0 font-mono text-lg font-extrabold text-[var(--blue)] tabular-nums">
                  {avg} / 5
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
          <ClipboardList className="h-6 w-6 text-[var(--blue)]" /> Questionnaire étudiant
        </h1>
        <p className="text-sm text-[var(--ink-2)]">
          Aide-nous à améliorer ESTM Entraide (notes de 1 = Pas du tout d’accord à 5 = Tout à fait d’accord).
        </p>
      </div>

      {!open ? (
        <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="Le questionnaire est actuellement fermé" />
      ) : (
        <form onSubmit={submitSurvey} className="estm-card p-4 sm:p-5 space-y-4">
          {SURVEY_QUESTIONS.map(([k, label]) => (
            <div key={k} className="space-y-1.5 border-b border-[var(--line)] pb-3 last:border-none">
              <div className="text-sm font-semibold">{label}</div>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [k]: n }))}
                    className={`h-10 flex-1 max-w-[52px] rounded-xl font-mono text-xs font-bold cursor-pointer transition-colors ${
                      Number(answers[k]) === n
                        ? 'bg-[var(--blue)] text-white'
                        : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div>
            <label className="mb-1 block text-xs font-bold">Commentaire libre (optionnel)</label>
            <textarea
              className="estm-input min-h-[80px]"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ce que tu apprécies ou voudrais voir amélioré..."
            />
          </div>

          <button type="submit" disabled={saving} className="estm-btn-primary px-6 py-2.5 text-sm cursor-pointer">
            {saving ? 'Enregistrement...' : 'Envoyer mes réponses'}
          </button>
        </form>
      )}
    </div>
  );
}
