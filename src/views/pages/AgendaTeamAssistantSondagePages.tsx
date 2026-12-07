import React, { useEffect, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckSquare,
  ClipboardList,
  Download,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, frDateTime } from '../../models/apiClient';
import { EmptyState, MarkdownBody } from '../components/UiPrimitives';
import type { AgendaEvent, AppBootstrap, DeskType, TeamTask, User } from '../../models/types';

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
  onHandoffGuichet,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onHandoffGuichet: (prefill: { desk: DeskType; subject: string; body: string }) => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [history, setHistory] = useState<Array<{ id: number; role: 'user' | 'assistant'; body: string }>>([]);
  const [used, setUsed] = useState(0);
  const [limit, setLimit] = useState(15);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<{ history: typeof history; used: number; limit: number }>('/api/assistant');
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
    if (!question.trim()) return;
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Bot className="h-6 w-6 text-[var(--blue)]" /> Assistant ESTM
          </h1>
          <p className="text-sm text-[var(--ink-2)]">
            Répond à tes questions sur la scolarité, la FAQ, l’agenda et les outils de la plateforme.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      <div className="estm-card flex h-[calc(100dvh-22.5rem-env(safe-area-inset-bottom))] min-h-[280px] lg:h-[min(58dvh,560px)] flex-col overflow-hidden">
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
          {history.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="h-6 w-6" />}
              title="Pose ta question à l’Assistant ESTM"
              hint="Ex. « Comment obtenir une attestation de scolarité ? » ou « Quand a lieu la prochaine permanence ? »"
            />
          ) : (
            history.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] sm:max-w-[85%] min-w-0 rounded-2xl px-3.5 sm:px-4 py-3 text-sm break-words ${
                    m.role === 'user' ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink)]'
                  }`}
                >
                  {m.role === 'assistant' ? <MarkdownBody text={m.body} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="shrink-0 border-t border-[var(--line)] p-2.5 sm:p-3 space-y-2">
          {lastUserQuestion && bootstrap.user?.role !== 'admin' && bootstrap.user?.role !== 'staff' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--paper-2)] px-3 py-2 text-xs">
              <span className="text-[var(--ink-2)]">Besoin d’un responsable humain ?</span>
              <button
                type="button"
                onClick={() =>
                  onHandoffGuichet({
                    desk: 'accueil',
                    subject: lastUserQuestion.slice(0, 80),
                    body: lastUserQuestion,
                  })
                }
                className="font-bold text-[var(--blue)] hover:underline cursor-pointer"
              >
                Transférer au Guichet ESTM →
              </button>
            </div>
          )}

          <form onSubmit={ask} className="flex gap-2 min-w-0">
            <input
              className="estm-input min-w-0 flex-1"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Pose une question..."
            />
            <button type="submit" disabled={asking} className="estm-btn-primary shrink-0 px-4 py-2 text-sm cursor-pointer">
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
