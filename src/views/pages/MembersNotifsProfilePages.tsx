import React, { useEffect, useState } from 'react';
import { Bell, BellOff, CheckCheck, ExternalLink, KeyRound, LogOut, Mail, MessageSquare, MessagesSquare, Search, Smartphone, Trash2, UserCheck, Users, Volume2, VolumeX } from 'lucide-react';
import { ago, apiFetch, buildTeamsChatUrl } from '../../models/apiClient';
import {
  getDeviceNotificationPermission,
  isDeviceNotificationEnabled,
  isDeviceNotificationSupported,
  requestDeviceNotificationPermission,
  setDeviceNotificationEnabled,
  showDeviceNotification,
  syncPushSubscription,
  testServerPush,
  unsubscribePushSubscription,
} from '../../models/deviceNotifications';
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from '../../models/notificationSound';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { Avatar, ClassBadge, EmptyState, SubjectChip } from '../components/UiPrimitives';
import type { AppBootstrap, NotificationItem, User } from '../../models/types';

interface MemberRow extends User {
  teams_email?: string;
  help_ids: number[];
  need_ids: number[];
}

export function MembersPage({ bootstrap }: { bootstrap: AppBootstrap }) {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ members: MemberRow[] }>('/api/members')
      .then((r) => setMembers(r.members))
      .catch(() => setMembers([]))
      .finally(() => setLoading(false));
  }, [bootstrap.space]);

  const subMap = new Map(bootstrap.subjects.map((s) => [s.id, s]));
  const visible = members.filter((m) =>
    !q.trim()
      ? true
      : m.name.toLowerCase().includes(q.toLowerCase()) ||
        m.klass.toLowerCase().includes(q.toLowerCase()) ||
        m.bio.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Membres de la promotion</h1>
          <p className="text-sm text-[var(--ink-2)] tabular-nums">{members.length} inscrit(s) actif(s)</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
          <input
            className="estm-input !pl-8 !py-2 !text-xs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Rechercher un camarade..."
          />
        </div>
      </div>

      {loading ? (
        <div className="estm-card h-44 animate-pulse" />
      ) : visible.length === 0 ? (
        <EmptyState icon={<Users className="h-6 w-6" />} title="Aucun membre trouvé" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((m) => {
            const teamsUrl =
              m.id !== bootstrap.user?.id ? buildTeamsChatUrl(m.teams_email || '') : '';
            return (
              <div key={m.id} className="estm-card min-w-0 p-4 flex flex-col justify-between gap-2.5">
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={m.name} />
                    <div className="min-w-0">
                      <div className="font-bold text-sm truncate">{m.name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        <ClassBadge klass={m.klass} role={m.role} staffRole={m.staff_role} />
                      </div>
                    </div>
                  </div>
                  {m.bio && <p className="text-xs text-[var(--ink-2)] line-clamp-2">{m.bio}</p>}
                  {m.help_ids.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {m.help_ids.slice(0, 3).map((sid) => {
                        const sub = subMap.get(sid);
                        return sub ? <SubjectChip key={sid} subject={sub} /> : null;
                      })}
                    </div>
                  )}
                </div>
                {teamsUrl && (
                  <div className="pt-1">
                    <a
                      href={teamsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#5B5FC7]/30 bg-[#5B5FC7]/10 px-2.5 py-1.5 text-[11px] font-bold text-[#464EB8] dark:text-[#a8acf5] hover:bg-[#5B5FC7]/20 transition-colors"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Contacter sur Teams</span>
                      <ExternalLink className="h-3 w-3 opacity-75" />
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NotificationsPage({
  bootstrap,
  onRefreshBootstrap,
  onNavigateUrl,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onRefreshBootstrap: () => Promise<void>;
  onNavigateUrl: (url: string) => void;
  onToast?: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [soundOn, setSoundOn] = useState<boolean>(() => isNotificationSoundEnabled());
  const [devicePerm, setDevicePerm] = useState(() => getDeviceNotificationPermission());
  const [deviceOn, setDeviceOn] = useState<boolean>(() => isDeviceNotificationEnabled());
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: NotificationItem[] }>('/api/notifications');
      setItems(res.items);
    } catch (ex) {
      onToast?.((ex as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([load(), onRefreshBootstrap()]).catch(() => {});
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setNotificationSoundEnabled(next);
    if (next) {
      playNotificationSound(true);
      onToast?.('Son des notifications activé.');
    } else {
      onToast?.('Son des notifications coupé.');
    }
  };

  const handleToggleDevice = async () => {
    if (!isDeviceNotificationSupported()) {
      onToast?.('Ce navigateur ne prend pas en charge les notifications écran.', 'err');
      return;
    }
    if (devicePerm !== 'granted') {
      const perm = await requestDeviceNotificationPermission();
      setDevicePerm(perm);
      if (perm === 'granted') {
        setDeviceOn(true);
        playNotificationSound(true);
        await syncPushSubscription(bootstrap.push_vapid_public_key, bootstrap.user?.id, true);
        await showDeviceNotification({
          title: 'ESTM Entraide',
          body: 'Les notifications s’afficheront sur ton appareil même lorsque l’application est fermée.',
          force: true,
          onNavigateUrl,
        });
        onToast?.('Notifications sur l’écran et en arrière-plan activées.');
      } else {
        onToast?.('Autorise les notifications dans les réglages du navigateur.', 'err');
      }
      return;
    }
    const next = !deviceOn;
    setDeviceOn(next);
    setDeviceNotificationEnabled(next);
    if (next) {
      await syncPushSubscription(bootstrap.push_vapid_public_key, bootstrap.user?.id, true);
    } else {
      await unsubscribePushSubscription();
    }
    onToast?.(next ? 'Notifications sur l’écran activées.' : 'Notifications sur l’écran désactivées.');
  };

  const handleTestNotification = async () => {
    playNotificationSound(true);
    let perm = getDeviceNotificationPermission();
    if (perm === 'default') {
      perm = await requestDeviceNotificationPermission();
      setDevicePerm(perm);
    }
    if (perm === 'granted') {
      setDeviceOn(true);
      setDeviceNotificationEnabled(true);
      await syncPushSubscription(bootstrap.push_vapid_public_key, bootstrap.user?.id, true);
      const pushRes = await testServerPush();
      if (pushRes.sent === 0) {
        await showDeviceNotification({
          title: 'Test · ESTM Entraide',
          body: 'Les alertes s’affichent sur ton écran accompagnées du son.',
          force: true,
          onNavigateUrl,
        });
      } else {
        await showDeviceNotification({
          title: 'Test · ESTM Entraide',
          body: 'Push temps réel + notification arrière-plan actifs.',
          tag: `estm-test-local-${Date.now()}`,
          force: true,
          onNavigateUrl,
        });
      }
      onToast?.('Notification écran et son déclenchés.');
    } else {
      onToast?.('Son déclenché. Autorise les notifications dans le navigateur pour l’affichage écran.');
    }
  };

  const markAllRead = async () => {
    const prev = items;
    const now = Math.floor(Date.now() / 1000);
    setItems((cur) => cur.map((x) => (x.read_at === 0 ? { ...x, read_at: now } : x)));
    setBusyAction('read-all');
    try {
      await apiFetch('/api/notifications/read', { method: 'POST', body: {} });
      await onRefreshBootstrap();
    } catch (ex) {
      setItems(prev);
      onToast?.((ex as Error).message, 'err');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Notifications</h1>
          <p className="text-sm text-[var(--ink-2)]">Alertes écran + son pour Guichet, Entraide, Mentorat, Groupes et Vote Numérique, même application fermée.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDeviceNotificationSupported() && (
            <button
              type="button"
              onClick={handleToggleDevice}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                devicePerm === 'granted' && deviceOn
                  ? 'border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]'
                  : 'border-[var(--line-2)] text-[var(--ink-2)] hover:text-[var(--blue)]'
              }`}
            >
              {devicePerm === 'granted' && deviceOn ? (
                <Smartphone className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              {devicePerm === 'granted'
                ? deviceOn
                  ? 'Écran activé'
                  : 'Écran coupé'
                : devicePerm === 'denied'
                  ? 'Écran bloqué'
                  : 'Activer sur l’écran'}
            </button>
          )}
          <button
            type="button"
            onClick={toggleSound}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
              soundOn
                ? 'border-[var(--blue)] bg-[var(--blue-soft)] text-[var(--blue)]'
                : 'border-[var(--line-2)] text-[var(--ink-2)]'
            }`}
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundOn ? 'Son activé' : 'Son coupé'}
          </button>
          <button
            type="button"
            onClick={handleTestNotification}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-3 py-2 text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5" /> Tester alerte + son
          </button>
          {items.length > 0 && (
            <>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={markAllRead}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5 text-[var(--blue)]" /> Tout marquer lu
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  const prev = items;
                  setItems([]);
                  setBusyAction('clear-all');
                  try {
                    await apiFetch('/api/notifications/all', { method: 'DELETE' });
                    await onRefreshBootstrap();
                  } catch (ex) {
                    setItems(prev);
                    onToast?.((ex as Error).message, 'err');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--line-2)] px-3 py-2 text-xs font-semibold text-[var(--bad)] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> {busyAction === 'clear-all' ? 'Suppression...' : 'Vider'}
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? (
        <div className="estm-card h-44 animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell className="h-6 w-6" />} title="Aucune notification" />
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <div
              key={n.id}
              className={`estm-card flex items-start justify-between gap-2.5 sm:gap-3 p-3.5 sm:p-4 ${
                n.read_at === 0 ? 'border-[var(--blue)] bg-[var(--blue-soft)]/30' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  if (n.read_at === 0) {
                    const now = Math.floor(Date.now() / 1000);
                    setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
                    apiFetch('/api/notifications/read', { method: 'POST', body: { id: n.id } })
                      .then(() => onRefreshBootstrap())
                      .catch(() => {});
                  }
                  onNavigateUrl(n.url);
                }}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {n.kind === 'mentoring' && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--blue-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--blue)]">
                      <MessagesSquare className="h-3 w-3" /> Mentorat
                    </span>
                  )}
                  <span className="font-bold text-sm text-[var(--ink)] break-words">{n.title}</span>
                  {n.n > 1 && (
                    <span className="shrink-0 rounded bg-[var(--blue)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                      {n.n}
                    </span>
                  )}
                </div>
                {n.body && <p className="mt-0.5 text-xs text-[var(--ink-2)] break-words">{n.body}</p>}
                <span className="mt-1 block text-[11px] text-[var(--ink-3)]">{ago(n.created_at)}</span>
              </button>
              <button
                type="button"
                aria-label="Supprimer la notification"
                onClick={async () => {
                  const prev = items;
                  setItems((cur) => cur.filter((x) => x.id !== n.id));
                  try {
                    await apiFetch(`/api/notifications/${n.id}`, { method: 'DELETE' });
                    await onRefreshBootstrap();
                  } catch (ex) {
                    setItems(prev);
                    onToast?.((ex as Error).message, 'err');
                  }
                }}
                className="shrink-0 p-1.5 text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfilePage({
  bootstrap,
  theme,
  onSetTheme,
  onRefreshBootstrap,
  onLogout,
  onToast,
}: {
  bootstrap: AppBootstrap;
  theme: 'auto' | 'light' | 'dark';
  onSetTheme: (t: 'auto' | 'light' | 'dark') => void;
  onRefreshBootstrap: () => Promise<void>;
  onLogout: () => void;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const me = bootstrap.user!;
  const promo = bootstrap.promotions.find((p) => p.code === me.level);

  const [name, setName] = useState(me.name);
  const [bio, setBio] = useState(me.bio);
  const [klass, setKlass] = useState(me.klass);
  const [helpIds, setHelpIds] = useState<number[]>([]);
  const [needIds, setNeedIds] = useState<number[]>([]);

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [soundOn, setSoundOn] = useState<boolean>(() => isNotificationSoundEnabled());
  const [devicePerm, setDevicePerm] = useState(() => getDeviceNotificationPermission());
  const [deviceOn, setDeviceOn] = useState<boolean>(() => isDeviceNotificationEnabled());
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);

  useEffect(() => {
    apiFetch<{ help_ids: number[]; need_ids: number[] }>('/api/profile/subjects')
      .then((r) => {
        setHelpIds(r.help_ids);
        setNeedIds(r.need_ids);
      })
      .catch(() => {});
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await Promise.all([
        apiFetch('/api/profile', { method: 'POST', body: { name, bio, klass } }),
        apiFetch('/api/profile/subjects', { method: 'POST', body: { help_ids: helpIds, need_ids: needIds } }),
      ]);
      onToast('Profil mis à jour.');
      await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await apiFetch('/api/profile/password', { method: 'POST', body: { current: curPw, password: newPw } });
      setCurPw('');
      setNewPw('');
      onToast('Mot de passe mis à jour.');
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSavingPw(false);
    }
  };

  const changeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmail(true);
    try {
      await apiFetch('/api/auth/email-update', {
        method: 'POST',
        body: { email_old: me.email, email_new: newEmail, password: emailPw },
      });
      setNewEmail('');
      setEmailPw('');
      onToast('Adresse e-mail mise à jour.');
      await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSavingEmail(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="estm-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar name={me.name} size="lg" />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold truncate">{me.name}</h1>
            <p className="text-xs text-[var(--ink-3)] break-all">{me.email}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <ClassBadge klass={me.klass} role={me.role} staffRole={me.staff_role} />
              {promo && (
                <span className="rounded-md bg-[var(--blue-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--blue)]">
                  {promo.name}
                </span>
              )}
              {me.kairos_id && (
                <span className="rounded-md border border-[var(--line)] bg-[var(--paper-2)] px-2 py-0.5 text-[11px] font-bold text-[var(--ink-2)]">
                  Kairos : {me.kairos_id}
                </span>
              )}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer shrink-0"
        >
          <LogOut className="h-4 w-4" /> Déconnexion
        </button>
      </div>

      <form onSubmit={saveProfile} className="estm-card p-5 space-y-4">
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <UserCheck className="h-4 w-4 text-[var(--blue)]" /> Informations personnelles
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold">Nom complet</label>
            <input className="estm-input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {me.role !== 'admin' && me.role !== 'staff' && promo && promo.classes.length > 1 && (
            <div>
              <label className="mb-1 block text-xs font-bold">Classe</label>
              <select className="estm-input" value={klass} onChange={(e) => setKlass(e.target.value)}>
                {promo.classes.map((c) => (
                  <option key={c} value={c}>
                    Classe {c}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold">Bio / Présentation</label>
          <textarea
            className="estm-input min-h-[70px]"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Tes centres d'intérêt, projets, points forts..."
          />
        </div>

        {me.role !== 'staff' && bootstrap.subjects.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 pt-1">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[var(--ok)]">Matières où je peux aider</div>
              <div className="flex flex-wrap gap-1.5">
                {bootstrap.subjects.map((s) => {
                  const on = helpIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setHelpIds((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        on ? 'bg-[var(--ok)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
                      }`}
                    >
                      {s.name}{s.semester ? ` (${s.semester})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[var(--blue)]">Matières où je cherche de l’aide</div>
              <div className="flex flex-wrap gap-1.5">
                {bootstrap.subjects.map((s) => {
                  const on = needIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setNeedIds((p) => (on ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        on ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
                      }`}
                    >
                      {s.name}{s.semester ? ` (${s.semester})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <button type="submit" disabled={savingProfile} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer disabled:opacity-60">
          {savingProfile ? 'Enregistrement...' : 'Enregistrer le profil'}
        </button>
      </form>

      <div className="estm-card p-4 sm:p-5 space-y-4">
        <h2 className="font-display text-base font-bold">Apparence</h2>
        <div className="flex flex-wrap items-center gap-2">
          {([
            ['auto', 'Automatique'],
            ['light', 'Clair'],
            ['dark', 'Sombre'],
          ] as const).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => onSetTheme(val)}
              className={`min-h-[38px] rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
                theme === val ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="w-full max-w-xs">
          <PWAInstallButton />
        </div>
      </div>

      <div className="estm-card p-5 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <Bell className="h-4 w-4 text-[var(--blue)]" /> Notifications écran & Son
        </h2>
        <p className="text-xs text-[var(--ink-2)]">
          Affiche les notifications automatiques directement sur l’écran de ton appareil accompagnées d’un signal sonore (questions, mentorat, guichet, groupes, vote, agenda), même lorsque l’application installée est fermée.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {isDeviceNotificationSupported() && (
            <button
              type="button"
              onClick={async () => {
                if (devicePerm !== 'granted') {
                  const perm = await requestDeviceNotificationPermission();
                  setDevicePerm(perm);
                  if (perm === 'granted') {
                    setDeviceOn(true);
                    playNotificationSound(true);
                    await syncPushSubscription(bootstrap.push_vapid_public_key, me.id, true);
                    await showDeviceNotification({
                      title: 'ESTM Entraide',
                      body: 'Les notifications écran, arrière-plan et son sont activées.',
                      force: true,
                    });
                    onToast('Notifications sur l’écran activées.');
                  } else {
                    onToast('Autorise les notifications dans les paramètres de ton navigateur.', 'err');
                  }
                  return;
                }
                const next = !deviceOn;
                setDeviceOn(next);
                setDeviceNotificationEnabled(next);
                if (next) {
                  await syncPushSubscription(bootstrap.push_vapid_public_key, me.id, true);
                } else {
                  await unsubscribePushSubscription();
                }
                onToast(next ? 'Notifications sur l’écran activées.' : 'Notifications sur l’écran coupées.');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
                devicePerm === 'granted' && deviceOn
                  ? 'bg-[var(--ok)] text-white'
                  : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
              }`}
            >
              {devicePerm === 'granted' && deviceOn ? (
                <Smartphone className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              {devicePerm === 'granted'
                ? deviceOn
                  ? 'Affichage écran activé'
                  : 'Affichage écran coupé'
                : devicePerm === 'denied'
                  ? 'Écran bloqué (navigateur)'
                  : 'Activer sur l’écran'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              setNotificationSoundEnabled(next);
              if (next) {
                playNotificationSound(true);
                onToast('Son des notifications activé.');
              } else {
                onToast('Son des notifications coupé.');
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
              soundOn ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
            }`}
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundOn ? 'Son activé' : 'Son coupé'}
          </button>
          <button
            type="button"
            onClick={async () => {
              playNotificationSound(true);
              let perm = getDeviceNotificationPermission();
              if (perm === 'default') {
                perm = await requestDeviceNotificationPermission();
                setDevicePerm(perm);
              }
              if (perm === 'granted') {
                setDeviceOn(true);
                setDeviceNotificationEnabled(true);
                await syncPushSubscription(bootstrap.push_vapid_public_key, me.id, true);
                const pushRes = await testServerPush();
                if (pushRes.sent === 0) {
                  await showDeviceNotification({
                    title: 'Test · ESTM Entraide',
                    body: 'Voici comment s’affichent tes notifications avec le son.',
                    force: true,
                  });
                } else {
                  await showDeviceNotification({
                    title: 'Test · ESTM Entraide',
                    body: 'Notification arrière-plan et alerte écran actives.',
                    tag: `estm-test-local-${Date.now()}`,
                    force: true,
                  });
                }
                onToast('Alerte écran et son testés.');
              } else {
                onToast('Son joué. Autorise les alertes écran dans le navigateur pour voir le bandeau.');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-bold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5" /> Tester écran + son
          </button>
        </div>
      </div>

      <form onSubmit={changePassword} className="estm-card p-5 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <KeyRound className="h-4 w-4 text-[var(--blue)]" /> Modifier mon mot de passe
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="password"
            required
            className="estm-input"
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            placeholder="Mot de passe actuel"
          />
          <input
            type="password"
            required
            className="estm-input"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="Nouveau mot de passe (8 car. min)"
          />
        </div>
        <button type="submit" disabled={savingPw} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer disabled:opacity-60">
          {savingPw ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
        </button>
      </form>

      <form onSubmit={changeEmail} noValidate className="estm-card p-4 sm:p-5 space-y-3">
        <h2 className="flex items-center gap-2 font-display text-base font-bold">
          <Mail className="h-4 w-4 text-[var(--blue)]" /> Mettre à jour mon e-mail
        </h2>
        <p className="text-xs text-[var(--ink-2)] break-words">
          Adresse actuelle : <strong className="break-all">{me.email}</strong>. Saisis une nouvelle adresse e-mail valide{me.role === 'student' || me.role === 'manager' ? ' autorisée pour ta classe' : ''}.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="email"
            required
            className="estm-input"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="prenom.nom@domaine.com"
          />
          <input
            type="password"
            required
            className="estm-input"
            value={emailPw}
            onChange={(e) => setEmailPw(e.target.value)}
            placeholder="Mot de passe actuel"
          />
        </div>
        <button type="submit" disabled={savingEmail} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer disabled:opacity-60">
          {savingEmail ? 'Mise à jour...' : 'Mettre à jour mon e-mail'}
        </button>
      </form>
    </div>
  );
}
