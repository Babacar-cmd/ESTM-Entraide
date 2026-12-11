import {
  ArrowRight,
  Calendar,
  CheckSquare,
  Clock,
  HelpCircle,
  Inbox,
  MessageSquare,
  Newspaper,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Users,
  Vote,
} from 'lucide-react';
import { useHomeController } from '../../controllers/useHomeController';
import { ago, frDay } from '../../models/apiClient';
import type { AppBootstrap, PageId } from '../../models/types';
import { ConstellationMap } from '../components/ConstellationMap';
import { Avatar, ClassBadge, EmptyState } from '../components/UiPrimitives';

function EventDateChip({ ts }: { ts: number }) {
  const d = new Date(ts * 1000);
  if (!ts || Number.isNaN(d.getTime())) {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)]">
        <Calendar className="h-4 w-4" />
      </div>
    );
  }
  const day = d.toLocaleDateString('fr-FR', { day: '2-digit' });
  const mon = d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  return (
    <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--blue-soft)] text-[var(--blue)] leading-none">
      <span className="font-mono text-sm font-bold tabular-nums">{day}</span>
      <span className="mt-0.5 text-[10px] font-semibold capitalize">{mon}</span>
    </div>
  );
}

export function HomePage({
  bootstrap,
  onNavigate,
  onOpenPost,
  onOpenRoom,
  onOpenGroup,
}: {
  bootstrap: AppBootstrap;
  onNavigate: (page: PageId) => void;
  onOpenPost: (postId: number) => void;
  onOpenRoom: (scope: string) => void;
  onOpenGroup: (groupId: number) => void;
}) {
  const { data, loading, promo } = useHomeController(bootstrap);

  if (loading || !data) {
    return (
      <div className="space-y-5">
        <div className="estm-card h-40 animate-pulse" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="estm-card h-64 animate-pulse" />
          <div className="estm-card h-64 animate-pulse" />
        </div>
      </div>
    );
  }

  if (data.lean_view && data.office_stats) {
    const st = data.office_stats;
    const kpis = [
      {
        label: 'Guichet Accueil',
        val: st.pend_accueil,
        sub: 'demandes en attente',
        icon: <Inbox className="h-4 w-4 text-[var(--blue)]" />,
        page: 'guichet' as PageId,
      },
      {
        label: 'Guichet Comm.',
        val: st.pend_communication,
        sub: 'demandes en attente',
        icon: <MessageSquare className="h-4 w-4 text-[var(--s1)]" />,
        page: 'guichet' as PageId,
      },
      {
        label: 'Réponse moyenne',
        val: st.avg,
        sub: 'sur 90 derniers jours',
        icon: <Clock className="h-4 w-4 text-[var(--gold)]" />,
        page: 'guichet' as PageId,
      },
      {
        label: 'Nouveaux (7 j)',
        val: st.new7,
        sub: st.new7_sub,
        icon: <UserPlus className="h-4 w-4 text-[var(--ok)]" />,
        page: 'admin' as PageId,
      },
      {
        label: 'Vote Numérique',
        val: st.vote,
        sub: st.vote_sub || 'scrutin campus',
        icon: <Vote className="h-4 w-4 text-[var(--s4)]" />,
        page: 'vote' as PageId,
      },
    ];

    return (
      <div className="space-y-5 sm:space-y-6">
        <section className="estm-hero-banner p-4 sm:p-7">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 sm:gap-5">
            <div className="min-w-0 max-w-xl">
              <div className="text-xs font-semibold text-white/75">
                Bureau ESTM · Année académique {bootstrap.academic_year}
              </div>
              <h1 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
                Tableau de bord
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-white/80">
                Vue en direct du Guichet, des inscriptions, des tâches de l’équipe et du Vote Numérique.
              </p>
            </div>
            <div className="grid w-full grid-cols-1 min-[430px]:grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <button
                type="button"
                onClick={() => onNavigate('guichet')}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#141d75] shadow-md transition-transform hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
              >
                <Inbox className="h-4 w-4 shrink-0" />
                <span>Ouvrir le Guichet</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 cursor-pointer"
              >
                <Newspaper className="h-4 w-4 shrink-0" />
                <span>Publier au Journal</span>
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-3.5 xl:grid-cols-5">
          {kpis.map((kpi, idx) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.page)}
              className={`estm-card group min-w-0 p-3.5 sm:p-4 text-left hover:-translate-y-0.5 hover:border-[var(--blue)] cursor-pointer ${
                idx === kpis.length - 1 ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-3)] truncate">{kpi.label}</span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--paper-2)] transition-colors group-hover:bg-[var(--blue-soft)]">
                  {kpi.icon}
                </span>
              </div>
              <div className="mt-2 font-display text-xl sm:text-2xl font-extrabold text-[var(--ink)] tabular-nums truncate">
                {kpi.val}
              </div>
              <div className="mt-1 text-xs text-[var(--ink-3)] truncate">{kpi.sub}</div>
            </button>
          ))}
        </section>

        <section className="grid gap-5 sm:gap-6 lg:grid-cols-2">
          <div className="estm-card min-w-0 overflow-hidden p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)]">
                <CheckSquare className="h-4 w-4 text-[var(--blue)]" /> Tâches de l’équipe
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ouvrir l’équipe <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {(data.pending_tasks || []).length === 0 ? (
              <p className="py-6 text-sm text-[var(--ink-3)]">Aucune tâche en cours.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.pending_tasks!.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('team')}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{t.title}</div>
                      <div className="mt-0.5 text-xs text-[var(--ink-3)] truncate">
                        {t.assignee_name}
                        {t.due ? ` · Échéance ${t.due}` : ''}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-xs font-bold ${
                        t.status === 'doing' ? 'text-[var(--blue)]' : 'text-[var(--gold)]'
                      }`}
                    >
                      {t.status === 'doing' ? 'En cours' : 'À faire'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="estm-card min-w-0 overflow-hidden p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)]">
                <Calendar className="h-4 w-4 text-[var(--blue)]" /> Prochains événements
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('agenda')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Voir l’agenda <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {data.upcoming_events.length === 0 ? (
              <p className="py-6 text-sm text-[var(--ink-3)]">Aucun événement programmé.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.upcoming_events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('agenda')}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-center gap-3.5 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <EventDateChip ts={ev.starts_at} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{ev.title}</div>
                      <div className="mt-0.5 text-xs text-[var(--ink-3)] truncate">
                        {frDay(ev.starts_at)} {ev.place ? `· ${ev.place}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {(data.recent_journal || []).length > 0 && (
          <section className="estm-card min-w-0 overflow-hidden p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)]">
                <Newspaper className="h-4 w-4 text-[var(--blue)]" /> Dernières publications du Journal
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tout voir <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid divide-y divide-[var(--line)] md:grid-cols-3 md:divide-y-0 md:divide-x">
              {data.recent_journal!.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => onNavigate('journal')}
                  className="group min-w-0 py-4 md:px-4 md:first:pl-0 md:last:pr-0 text-left cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-[var(--blue)] truncate">
                    {j.category || 'Campus'} · <span className="text-[var(--ink-3)] font-normal">{ago(j.created_at)}</span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-[var(--ink)] line-clamp-1 group-hover:text-[var(--blue)] transition-colors">
                    {j.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)] line-clamp-2">{j.body}</p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="estm-hero-banner p-4 sm:p-7">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 sm:gap-5">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            {promo?.logo && (
              <div className="flex h-12 w-12 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl bg-white p-1 shadow-lg">
                <img
                  src={promo.logo}
                  alt={promo.name}
                  className="h-full w-full rounded-xl object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white/75 truncate">
                {promo?.name || bootstrap.space} · Année {bootstrap.academic_year}
              </div>
              <h1 className="mt-1 font-display text-xl min-[380px]:text-2xl font-extrabold tracking-tight text-white sm:text-3xl text-balance">
                Bonjour {bootstrap.user?.name.split(' ')[0]}
              </h1>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('help')}
              className="col-span-2 sm:col-span-1 inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#141d75] shadow-md transition-transform hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
            >
              <HelpCircle className="h-4 w-4 shrink-0" />
              <span>Poser une question</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 shrink-0" />
              <span>Salons</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vote')}
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 cursor-pointer"
            >
              <Vote className="h-4 w-4 shrink-0 text-[#f6c244]" />
              <span>Vote</span>
            </button>
            {((bootstrap.user?.role === 'manager' && bootstrap.user.level === bootstrap.space) ||
              (bootstrap.user?.role === 'admin' && bootstrap.space !== 'ADM')) && (
              <button
                type="button"
                onClick={() => onNavigate('promo')}
                className="col-span-2 sm:col-span-1 inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-[#f6c244]/60 bg-[#f6c244]/15 px-4 py-2.5 text-sm font-bold text-[#ffe599] backdrop-blur-xs transition-colors hover:bg-[#f6c244]/25 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#f6c244]" />
                <span>Gérer ma promotion</span>
              </button>
            )}
          </div>
        </div>

        {bootstrap.announcement && (
          <div className="relative z-10 mt-4 sm:mt-5 flex items-start gap-2.5 rounded-xl border border-white/15 bg-white/10 px-3.5 sm:px-4 py-3 text-xs sm:text-sm text-white/90 backdrop-blur-xs">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#f6c244]" />
            <p className="leading-relaxed min-w-0 break-words">{bootstrap.announcement}</p>
          </div>
        )}
      </section>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 min-w-0 space-y-5 sm:space-y-6">
          <ConstellationMap
            promo={promo}
            subjects={bootstrap.subjects}
            counts={data.subject_counts || {}}
            onSelectSubject={(sid) => onOpenRoom(`sub:${sid}`)}
          />

          <div className="estm-card overflow-hidden p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="font-display text-base font-bold text-[var(--ink)] truncate">
                Questions ouvertes en {promo?.name || bootstrap.space}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('help')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tout voir <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {(data.open_questions || []).length === 0 ? (
              <div className="pt-4">
                <EmptyState
                  icon={<HelpCircle className="h-5 w-5" />}
                  title="Aucune question en attente"
                  hint="Pose la première question pour lancer l'entraide dans ta promotion."
                />
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.open_questions!.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => onOpenPost(q.id)}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-center justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[var(--ink)] line-clamp-1">{q.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-3)]">
                        <span>{q.user_name}</span>
                        {q.user_klass && (
                          <>
                            <span aria-hidden="true">·</span>
                            <ClassBadge klass={q.user_klass} />
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{ago(q.created_at)}</span>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[var(--blue)] tabular-nums">
                      {q.replies_count} rép.
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0 space-y-5 sm:space-y-6">
          <div className="estm-card overflow-hidden p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)] min-w-0">
                <Calendar className="h-4 w-4 text-[var(--blue)] shrink-0" /> <span className="truncate">Prochains rendez-vous</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('agenda')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Agenda <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {data.upcoming_events.length === 0 ? (
              <p className="py-5 text-sm text-[var(--ink-3)]">Rien à l’agenda pour le moment.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.upcoming_events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('agenda')}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-center gap-3.5 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <EventDateChip ts={ev.starts_at} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{ev.title}</div>
                      <div className="mt-0.5 text-xs text-[var(--ink-3)] truncate">
                        {frDay(ev.starts_at)} {ev.place ? `· ${ev.place}` : ''}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="estm-card overflow-hidden p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)] min-w-0">
                <Users className="h-4 w-4 text-[var(--blue)] shrink-0" /> <span className="truncate">Mes groupes de travail</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('groups')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Groupes <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {(data.my_groups || []).length === 0 ? (
              <p className="py-5 text-sm text-[var(--ink-3)]">Tu n’as pas encore rejoint de groupe.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.my_groups!.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onOpenGroup(g.id)}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)] truncate">{g.name}</div>
                      {g.deadline && <div className="mt-0.5 text-xs text-[var(--ink-3)]">Échéance · {g.deadline}</div>}
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[var(--blue)] tabular-nums">
                      {g.members_count} membre{g.members_count > 1 ? 's' : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="estm-card overflow-hidden p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--line)]">
              <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)] min-w-0">
                <MessageSquare className="h-4 w-4 text-[var(--blue)] shrink-0" /> <span className="truncate">Messages récents dans les salons</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('rooms')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Salons <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {(data.recent_messages || []).length === 0 ? (
              <p className="py-5 text-sm text-[var(--ink-3)]">Aucun message récent.</p>
            ) : (
              <div className="divide-y divide-[var(--line)]">
                {data.recent_messages!.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOpenRoom(m.scope)}
                    className="-mx-4 sm:-mx-5 flex w-[calc(100%+2rem)] sm:w-[calc(100%+2.5rem)] items-start gap-3 px-4 sm:px-5 py-3.5 text-left transition-colors hover:bg-[var(--paper-2)]/55 cursor-pointer"
                  >
                    <Avatar name={m.user_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--ink)] truncate">{m.user_name}</span>
                        <span className="text-[var(--ink-3)] shrink-0">{ago(m.created_at)}</span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-2)] line-clamp-2">
                        {m.body || 'Fichier partagé'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
