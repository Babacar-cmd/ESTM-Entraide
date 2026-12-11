import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckSquare, ExternalLink, Lock, MessageSquare, Plus, Send, Square, Trash2, UserPlus, Users, Video } from 'lucide-react';
import { ago, apiFetch, buildTeamsChatUrl, filesToPayloads, isSafeTeamsUrl } from '../../models/apiClient';
import {
  Avatar,
  ClassBadge,
  EmptyState,
  FileAttachments,
  FilePicker,
  MarkdownBody,
  SubjectChip,
} from '../components/UiPrimitives';
import type { AppBootstrap, Message, User, Workgroup } from '../../models/types';

export function GroupsPage({
  bootstrap,
  selectedGroupId,
  onSelectGroup,
  onToast,
}: {
  bootstrap: AppBootstrap;
  selectedGroupId: number | null;
  onSelectGroup: (id: number | null) => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [groups, setGroups] = useState<Workgroup[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const [name, setName] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [goal, setGoal] = useState('');
  const [deadline, setDeadline] = useState('');
  const [teamsUrl, setTeamsUrl] = useState('');
  const [visibility, setVisibility] = useState<'open' | 'private'>('open');
  const [inviteIds, setInviteIds] = useState<number[]>([]);
  const [memberFilter, setMemberFilter] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [gRes, mRes] = await Promise.all([
        apiFetch<{ items: Workgroup[] }>('/api/groups'),
        apiFetch<{ members: User[] }>('/api/members'),
      ]);
      setGroups(gRes.items);
      setMembers(mRes.members);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [bootstrap.space]);

  const createGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await apiFetch<{ id: number }>('/api/groups', {
        method: 'POST',
        body: {
          name,
          subject_id: subjectId ? Number(subjectId) : null,
          goal,
          deadline,
          teams_url: teamsUrl,
          visibility,
          invite_ids: inviteIds,
        },
      });
      setShowNew(false);
      setName('');
      setGoal('');
      setDeadline('');
      setTeamsUrl('');
      setInviteIds([]);
      onToast('Groupe créé.');
      await load();
      onSelectGroup(res.id);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setCreating(false);
    }
  };

  const activeGroup = selectedGroupId ? groups.find((g) => g.id === selectedGroupId) || null : null;
  if (activeGroup) {
    return (
      <GroupDetail
        bootstrap={bootstrap}
        group={activeGroup}
        allMembers={members}
        onBack={() => onSelectGroup(null)}
        onReload={load}
        onUpdateGroup={(updated) => setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)))}
        onToast={onToast}
      />
    );
  }

  const subMap = new Map(bootstrap.subjects.map((s) => [s.id, s]));
  const filteredPick = members.filter(
    (m) => m.id !== bootstrap.user?.id && m.name.toLowerCase().includes(memberFilter.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">Groupes de travail</h1>
          <p className="text-sm text-[var(--ink-2)]">
            Monte des groupes publics ou privés avec tâches partagées et discussion intégrée.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Créer un groupe
        </button>
      </div>

      {showNew && (
        <form onSubmit={createGroup} className="estm-card p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">Nom du groupe</label>
              <input
                className="estm-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Projet Java / Révision Réseaux"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Matière</label>
              <select className="estm-input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="">Général</option>
                {bootstrap.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.semester ? ` (${s.semester})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold">Objectif</label>
              <input
                className="estm-input"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ex. Terminer le TP avant vendredi"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Échéance</label>
              <input type="date" className="estm-input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Lien Teams du groupe (optionnel)</label>
            <input
              type="url"
              className="estm-input"
              value={teamsUrl}
              onChange={(e) => setTeamsUrl(e.target.value)}
              placeholder="https://teams.microsoft.com/l/meetup-join/..."
            />
            <p className="mt-1 text-[11px] text-[var(--ink-3)]">
              Colle le lien d’une réunion ou d’un canal Teams pour permettre à ton groupe de s’y rejoindre en un clic.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['open', 'private'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setVisibility(v)}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  visibility === v ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
                }`}
              >
                {v === 'open' ? 'Ouvert à la promotion' : 'Privé (sur invitation)'}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold">Inviter des camarades ({inviteIds.length} sélectionné(s))</label>
            <input
              className="estm-input !py-1.5 !text-xs"
              value={memberFilter}
              onChange={(e) => setMemberFilter(e.target.value)}
              placeholder="Filtrer par prénom ou nom..."
            />
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-[var(--paper-2)] p-2.5">
              {filteredPick.map((m) => {
                const picked = inviteIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      setInviteIds((prev) => (picked ? prev.filter((id) => id !== m.id) : [...prev, m.id]))
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      picked ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper)] text-[var(--ink-2)]'
                    }`}
                  >
                    {m.name} {m.klass ? `(${m.klass})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button type="submit" disabled={creating} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
              {creating ? 'Création...' : 'Créer le groupe'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="estm-card h-44 animate-pulse" />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Aucun groupe de travail"
          hint="Crée un groupe pour réviser ou travailler sur un projet."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectGroup(g.id)}
              className="estm-card min-w-0 p-4 text-left hover:border-[var(--blue)] transition-colors cursor-pointer space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {g.visibility === 'private' && <Lock className="h-3.5 w-3.5 text-[var(--s7)] shrink-0" />}
                  {g.subject_id && subMap.get(g.subject_id) && <SubjectChip subject={subMap.get(g.subject_id)} />}
                  {g.teams_url && isSafeTeamsUrl(g.teams_url) && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#5B5FC7]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#464EB8] dark:text-[#a8acf5]">
                      <Video className="h-3 w-3" /> Teams
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold text-[var(--blue)] tabular-nums shrink-0">
                  {g.members.length} membre(s)
                </span>
              </div>
              <h3 className="font-display text-base font-bold text-[var(--ink)] break-words">{g.name}</h3>
              {g.goal && <p className="text-xs text-[var(--ink-2)] line-clamp-2">{g.goal}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-3)]">
                <span className="truncate">Par {g.owner_name}</span>
                <span className="shrink-0">{g.deadline ? `Échéance : ${g.deadline}` : ago(g.created_at)}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GroupDetail({
  bootstrap,
  group,
  allMembers,
  onBack,
  onReload,
  onUpdateGroup,
  onToast,
}: {
  bootstrap: AppBootstrap;
  group: Workgroup;
  allMembers: User[];
  onBack: () => void;
  onReload: () => Promise<void>;
  onUpdateGroup: (updated: Workgroup) => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [msgText, setMsgText] = useState('');
  const [msgFiles, setMsgFiles] = useState<File[]>([]);
  const [taskText, setTaskText] = useState('');
  const [inviteUid, setInviteUid] = useState('');
  const [editingTeams, setEditingTeams] = useState(false);
  const [teamsDraft, setTeamsDraft] = useState(group.teams_url || '');
  const [savingTeams, setSavingTeams] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [actionBusy, setActionBusy] = useState<'join' | 'leave' | 'delete' | null>(null);

  useEffect(() => {
    setTeamsDraft(group.teams_url || '');
  }, [group.id, group.teams_url]);

  const loadMsgs = async () => {
    try {
      const res = await apiFetch<{ items: Message[] }>(`/api/messages?scope=grp:${group.id}`);
      setMsgs(res.items);
    } catch {
      // ignore polling error
    }
  };

  useEffect(() => {
    loadMsgs();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadMsgs();
      }
    }, 12000);
    return () => clearInterval(id);
  }, [group.id]);

  const me = bootstrap.user!;
  const isMod = me.role === 'admin' || (me.role === 'manager' && me.level === group.level);

  const sendMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!msgText.trim() && msgFiles.length === 0) || sendingMsg) return;
    setSendingMsg(true);
    try {
      const payloads = await filesToPayloads(msgFiles, 3);
      await apiFetch('/api/messages', {
        method: 'POST',
        body: { scope: `grp:${group.id}`, body: msgText, files: payloads },
      });
      setMsgText('');
      setMsgFiles([]);
      await loadMsgs();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSendingMsg(false);
    }
  };

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskText.trim() || addingTask) return;
    setAddingTask(true);
    try {
      await apiFetch(`/api/groups/${group.id}/tasks`, { method: 'POST', body: { text: taskText } });
      setTaskText('');
      await onReload();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setAddingTask(false);
    }
  };

  const invCandidates = allMembers.filter(
    (m) => !group.members.some((gm) => gm.id === m.id) && !group.invited_ids.includes(m.id)
  );
  const otherTeamsEmails = group.members
    .filter((m) => m.id !== me.id)
    .map((m) => m.teams_email)
    .filter((e): e is string => Boolean(e));
  const groupTeamsChatUrl = buildTeamsChatUrl(otherTeamsEmails, group.name);
  const hasTeamsMeeting = Boolean(group.teams_url && isSafeTeamsUrl(group.teams_url));
  const canManageGroup = group.owner_id === me.id || isMod;

  const saveTeamsUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTeams(true);
    try {
      await apiFetch(`/api/groups/${group.id}/teams`, {
        method: 'PATCH',
        body: { teams_url: teamsDraft },
      });
      setEditingTeams(false);
      onToast(teamsDraft.trim() ? 'Lien Teams enregistré.' : 'Lien Teams retiré.');
      await onReload();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSavingTeams(false);
    }
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--blue)] hover:underline cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" /> Tous les groupes
      </button>

      <div className="estm-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold break-words">{group.name}</h1>
            {group.goal && <p className="mt-1 text-sm text-[var(--ink-2)]">{group.goal}</p>}
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              {group.members.length} membre(s){group.deadline ? ` · Échéance ${group.deadline}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {hasTeamsMeeting && (
              <a
                href={group.teams_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B5FC7] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#464EB8] transition-colors"
              >
                <Video className="h-3.5 w-3.5" /> Rejoindre sur Teams <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
            )}
            {groupTeamsChatUrl && (
              <a
                href={groupTeamsChatUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#5B5FC7]/35 bg-[#5B5FC7]/10 px-3.5 py-2 text-xs font-bold text-[#464EB8] dark:text-[#a8acf5] hover:bg-[#5B5FC7]/20 transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Chat Teams (groupe)
              </a>
            )}
            {canManageGroup && (
              <button
                type="button"
                onClick={() => setEditingTeams((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-3 py-2 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] cursor-pointer"
              >
                <Video className="h-3.5 w-3.5" /> {hasTeamsMeeting ? 'Modifier lien Teams' : 'Lien visio Teams'}
              </button>
            )}
            {!group.is_member ? (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={async () => {
                  setActionBusy('join');
                  try {
                    await apiFetch(`/api/groups/${group.id}/join`, { method: 'POST' });
                    await onReload();
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setActionBusy(null);
                  }
                }}
                className="estm-btn-primary px-4 py-2 text-sm cursor-pointer disabled:opacity-60"
              >
                {actionBusy === 'join' ? 'Connexion...' : 'Rejoindre le groupe'}
              </button>
            ) : (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={async () => {
                  setActionBusy('leave');
                  try {
                    await apiFetch(`/api/groups/${group.id}/leave`, { method: 'POST' });
                    await onReload();
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setActionBusy(null);
                  }
                }}
                className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {actionBusy === 'leave' ? 'Sortie...' : 'Quitter'}
              </button>
            )}
            {canManageGroup && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={async () => {
                  setActionBusy('delete');
                  try {
                    await apiFetch(`/api/groups/${group.id}`, { method: 'DELETE' });
                    onToast('Groupe supprimé.');
                    await onReload();
                    onBack();
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setActionBusy(null);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] px-3 py-2 text-xs font-semibold text-[var(--bad)] cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" /> {actionBusy === 'delete' ? 'Suppression...' : 'Supprimer'}
              </button>
            )}
          </div>
        </div>

        {editingTeams && canManageGroup && (
          <form onSubmit={saveTeamsUrl} className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
            <input
              type="url"
              className="estm-input !text-xs !py-1.5 flex-1 min-w-0 sm:min-w-[220px]"
              value={teamsDraft}
              onChange={(e) => setTeamsDraft(e.target.value)}
              placeholder="https://teams.microsoft.com/l/meetup-join/..."
            />
            <button
              type="submit"
              disabled={savingTeams}
              className="estm-btn-primary px-3.5 py-1.5 text-xs cursor-pointer"
            >
              {savingTeams ? 'Enregistrement...' : 'Enregistrer'}
            </button>
            <button
              type="button"
              onClick={() => {
                setTeamsDraft(group.teams_url || '');
                setEditingTeams(false);
              }}
              className="rounded-xl border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Annuler
            </button>
          </form>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5 min-w-0 space-y-5">
          <div className="estm-card p-4 space-y-3">
            <h2 className="font-display text-sm font-bold">Membres ({group.members.length})</h2>
            <div className="flex flex-wrap gap-2">
              {group.members.map((m) => {
                const memberTeamsUrl = m.id !== me.id ? buildTeamsChatUrl(m.teams_email || '') : '';
                return (
                  <div key={m.id} className="estm-card-soft inline-flex max-w-full flex-wrap items-center gap-2 px-2.5 py-1.5 text-xs">
                    <Avatar name={m.name} size="sm" />
                    <span className="font-semibold truncate">{m.name}</span>
                    <ClassBadge klass={m.klass} />
                    {memberTeamsUrl && (
                      <a
                        href={memberTeamsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Contacter ${m.name} sur Teams`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#5B5FC7]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#464EB8] dark:text-[#a8acf5] hover:bg-[#5B5FC7]/25 transition-colors"
                      >
                        <MessageSquare className="h-3 w-3" /> Teams
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
            {(group.is_member || isMod) && invCandidates.length > 0 && (
              <div className="flex flex-wrap sm:flex-nowrap gap-2 pt-1 min-w-0">
                <select className="estm-input !text-xs !py-1.5 flex-1 min-w-0" value={inviteUid} onChange={(e) => setInviteUid(e.target.value)}>
                  <option value="">Inviter un membre...</option>
                  {invCandidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.klass ? `(${m.klass})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!inviteUid || inviting}
                  onClick={async () => {
                    setInviting(true);
                    try {
                      await apiFetch(`/api/groups/${group.id}/invite`, {
                        method: 'POST',
                        body: { user_id: Number(inviteUid) },
                      });
                      setInviteUid('');
                      onToast('Invitation envoyée.');
                      await onReload();
                    } catch (ex) {
                      onToast((ex as Error).message, 'err');
                    } finally {
                      setInviting(false);
                    }
                  }}
                  className="estm-btn-primary inline-flex min-h-[38px] items-center gap-1 px-3 py-1.5 text-xs cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <UserPlus className="h-3.5 w-3.5" /> {inviting ? 'Envoi...' : 'Inviter'}
                </button>
              </div>
            )}
          </div>

          <div className="estm-card p-4 space-y-3">
            <h2 className="font-display text-sm font-bold">Tâches du groupe</h2>
            {group.tasks.length === 0 ? (
              <p className="text-xs text-[var(--ink-3)]">Aucune tâche pour l’instant.</p>
            ) : (
              <div className="space-y-1.5">
                {group.tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={async () => {
                      const prev = group;
                      onUpdateGroup({
                        ...group,
                        tasks: group.tasks.map((x) => (x.id === t.id ? { ...x, done: x.done ? 0 : 1 } : x)),
                      });
                      try {
                        await apiFetch(`/api/groups/${group.id}/tasks/${t.id}`, { method: 'PATCH' });
                      } catch (ex) {
                        onUpdateGroup(prev);
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="estm-card-soft flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs cursor-pointer"
                  >
                    {t.done ? (
                      <CheckSquare className="h-4 w-4 text-[var(--ok)] shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                    )}
                    <span className={`min-w-0 break-words ${t.done ? 'line-through text-[var(--ink-3)]' : 'font-medium'}`}>{t.text}</span>
                  </button>
                ))}
              </div>
            )}

            {(group.is_member || me.role === 'admin') && (
              <form onSubmit={addTask} className="flex gap-2 min-w-0">
                <input
                  className="estm-input !text-xs !py-1.5 min-w-0 flex-1"
                  value={taskText}
                  onChange={(e) => setTaskText(e.target.value)}
                  placeholder="Nouvelle tâche..."
                />
                <button type="submit" disabled={addingTask} className="estm-btn-primary shrink-0 px-3 py-1.5 text-xs cursor-pointer disabled:opacity-60">
                  {addingTask ? '...' : 'Ajouter'}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 min-w-0 estm-card flex h-[min(460px,56dvh)] min-h-[300px] flex-col overflow-hidden">
          <div className="border-b border-[var(--line)] px-4 py-3 text-sm font-bold">Discussion du groupe</div>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 sm:p-4">
            {msgs.map((m) => (
              <div key={m.id} className="flex items-start gap-2 min-w-0">
                <Avatar name={m.user_name} size="sm" />
                <div className="min-w-0 flex-1 estm-card-soft px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold">{m.user_name}</span>
                    <span className="text-[var(--ink-3)]">{ago(m.created_at)}</span>
                  </div>
                  {m.body && <MarkdownBody text={m.body} className="mt-1" />}
                  <FileAttachments files={m.files} />
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={sendMsg} className="shrink-0 border-t border-[var(--line)] p-2.5 sm:p-3 space-y-2">
            <div className="flex gap-2 min-w-0">
              <input
                className="estm-input min-w-0 flex-1"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Écrire dans le groupe..."
              />
              <button type="submit" disabled={sendingMsg} className="estm-btn-primary shrink-0 px-4 py-2 text-sm cursor-pointer disabled:opacity-60">
                <Send className="h-4 w-4" />
              </button>
            </div>
            <FilePicker files={msgFiles} onChange={setMsgFiles} max={3} label="Joindre un fichier" />
          </form>
        </div>
      </div>
    </div>
  );
}
