import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  ExternalLink,
  GraduationCap,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiFetch,
  DESK_LABELS,
  formatSemesterLabel,
  frDateTime,
  getDefaultSemesterForLevel,
  getOrderedSemestersForLevel,
  imageFileToUploadPayload,
  ROLE_LABELS,
} from '../../models/apiClient';
import { buildRestoreRequestPayload } from '../../models/clientSqliteParser';
import type { AppBootstrap, User } from '../../models/types';

interface ClassRosterInfo {
  name: string;
  max_students: number;
  registered_count: number;
  remaining_slots: number | null;
  entries: Array<{ email: string; kairos_id: string; registered: boolean; pending: boolean; user_name: string }>;
}

interface PromoRosterInfo {
  code: string;
  name: string;
  max_students: number;
  registered_count: number;
  remaining_slots: number | null;
  allowed_emails: string[];
  classes?: ClassRosterInfo[];
  entries: Array<{ email: string; kairos_id?: string; registered: boolean; pending: boolean; user_name: string }>;
}

interface ResetRow {
  user_id: number;
  user_name: string;
  user_email: string;
  user_role?: string;
  user_promo?: string;
  user_klass?: string;
  code_plain: string;
  created_at?: number;
  expires_at: number;
}

interface AdminOverview {
  users: User[];
  resets: ResetRow[];
  promo_rosters?: PromoRosterInfo[];
  signup_open?: boolean;
  signup_code?: string;
  require_manual_approval?: boolean;
  survey_open?: boolean;
  ai_on?: boolean;
  ai_limit?: number;
  security_log: Array<{ id: number; ts: number; ip: string; kind: string; detail: string; user_name: string }>;
  audit_log: Array<{ id: number; actor_name: string; promo: string; action: string; detail: string; created_at: number }>;
  year_archives: Array<{
    id: number;
    year: string;
    next_year: string;
    closed_at: number;
    n_pass: number;
    n_rep: number;
    n_grad: number;
  }>;
  stats: { users: number; posts: number; messages: number; groups: number; promotions: number; subjects: number };
}

type AdminTab = 'overview' | 'users' | 'resets' | 'promos' | 'subjects' | 'settings' | 'security';
type UserFilter = 'all' | 'pending' | 'students' | 'managers' | 'staff' | 'restricted';

const VALID_ADMIN_TABS: AdminTab[] = ['overview', 'users', 'resets', 'promos', 'subjects', 'settings', 'security'];

function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildResetMessage(r: ResetRow): string {
  return [
    `Bonjour ${r.user_name},`,
    '',
    `Voici ton code de réinitialisation de mot de passe ESTM Entraide : ${r.code_plain}`,
    `Ce code est valable jusqu'à ${frDateTime(r.expires_at)}.`,
    '',
    "Rends-toi sur « Mot de passe oublié ? » → « J’ai déjà un code » pour définir un nouveau mot de passe.",
    '',
    'Administration ESTM Entraide',
  ].join('\n');
}

function generateStrongTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const digits = '23456789';
  let out = 'Estm';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  out += digits[Math.floor(Math.random() * digits.length)];
  return out;
}

function normalizeRosterKairos(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeRosterEmail(raw: string): string {
  return raw
    .replace(/^[<"']+|[>"']+$/g, '')
    .replace(/[\u200B-\u200D\uFEFF\s]+/g, '')
    .toLowerCase();
}

function canonicalRosterEmail(email: string): string {
  const norm = normalizeRosterEmail(email);
  const at = norm.indexOf('@');
  if (at <= 0) return norm;
  const local = norm.slice(0, at);
  const domain = norm.slice(at + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return `${local.split('+')[0].replace(/\./g, '')}@gmail.com`;
  }
  return norm;
}

function isValidRosterEmailClient(email: string): boolean {
  const norm = normalizeRosterEmail(email);
  if (!norm || norm.length > 120 || norm.includes('..')) return false;
  const at = norm.indexOf('@');
  if (at <= 0) return false;
  const local = norm.slice(0, at);
  const domain = norm.slice(at + 1);
  if ((domain === 'gmail.com' || domain === 'googlemail.com') && local.includes('+')) return false;
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(
    norm
  );
}

function dedupeValidRosterEntries(
  rawEntries: Array<{ kairos_id: string; email: string }>
): Array<{ kairos_id: string; email: string }> {
  const valid: Array<{ kairos_id: string; email: string }> = [];
  const seenCanon = new Set<string>();
  const seenKairos = new Set<string>();
  for (const item of rawEntries) {
    const kTok = normalizeRosterKairos(item?.kairos_id || '');
    const eTok = normalizeRosterEmail(item?.email || '');
    if (kTok.length < 2 || !isValidRosterEmailClient(eTok)) continue;
    const canon = canonicalRosterEmail(eTok);
    if (seenCanon.has(canon) || seenKairos.has(kTok)) continue;
    seenCanon.add(canon);
    seenKairos.add(kTok);
    valid.push({ kairos_id: kTok, email: eTok });
  }
  return valid;
}

function parseSingleLineRoster(text: string): {
  nonEmptyLines: number;
  entries: Array<{ kairos_id: string; email: string }>;
  bad: number;
  duplicates: number;
} {
  const lines = text.split(/\r?\n/);
  const entries: Array<{ kairos_id: string; email: string }> = [];
  const seenCanon = new Set<string>();
  const seenKairos = new Set<string>();
  let nonEmptyLines = 0;
  let bad = 0;
  let duplicates = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    nonEmptyLines += 1;
    const parts = trimmed
      .split(/[\s,;|]+/)
      .map((s) => s.replace(/^[<"']+|[>"']+$/g, '').replace(/[\u200B-\u200D\uFEFF]+/g, '').trim())
      .filter(Boolean);
    const emailIdx = parts.findIndex((tok) => tok.includes('@'));
    if (emailIdx === -1) {
      bad += 1;
      continue;
    }
    const eTok = normalizeRosterEmail(parts[emailIdx]);
    const otherTokens = parts.filter((_, idx) => idx !== emailIdx && !/^\d+\.$/.test(parts[idx]));
    const kTok = normalizeRosterKairos(otherTokens[0] || '');
    if (!isValidRosterEmailClient(eTok) || kTok.length < 2 || otherTokens.length !== 1) {
      bad += 1;
      continue;
    }
    const canon = canonicalRosterEmail(eTok);
    if (seenCanon.has(canon) || seenKairos.has(kTok)) {
      duplicates += 1;
      continue;
    }
    seenCanon.add(canon);
    seenKairos.add(kTok);
    entries.push({ kairos_id: kTok, email: eTok });
  }
  return { nonEmptyLines, entries, bad, duplicates };
}

function parseBulkRosterPairs(
  kairosText: string,
  emailsText: string
): {
  kairosCount: number;
  emailCount: number;
  entries: Array<{ kairos_id: string; email: string }>;
  bad: number;
  duplicates: number;
} {
  const rawK = kairosText.split(/\r?\n/).map(normalizeRosterKairos);
  const rawE = emailsText.split(/\r?\n/).map(normalizeRosterEmail);
  while (rawK.length > 0 && !rawK[rawK.length - 1]) rawK.pop();
  while (rawE.length > 0 && !rawE[rawE.length - 1]) rawE.pop();

  const maxRows = Math.max(rawK.length, rawE.length);
  const entries: Array<{ kairos_id: string; email: string }> = [];
  const seenCanon = new Set<string>();
  const seenKairos = new Set<string>();
  let kairosCount = 0;
  let emailCount = 0;
  let bad = 0;
  let duplicates = 0;

  for (let i = 0; i < maxRows; i += 1) {
    const kTok = rawK[i] || '';
    const eTok = rawE[i] || '';
    if (!kTok && !eTok) continue;
    if (kTok) kairosCount += 1;
    if (eTok) emailCount += 1;
    if (!kTok || !eTok || !isValidRosterEmailClient(eTok) || kTok.length < 2) {
      bad += 1;
      continue;
    }
    const canon = canonicalRosterEmail(eTok);
    if (seenCanon.has(canon) || seenKairos.has(kTok)) {
      duplicates += 1;
      continue;
    }
    seenCanon.add(canon);
    seenKairos.add(kTok);
    entries.push({ kairos_id: kTok, email: eTok });
  }
  return { kairosCount, emailCount, entries, bad, duplicates };
}

export function AdminPage({
  bootstrap,
  initialTab,
  onRefreshBootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  initialTab?: string | null;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const resolvedInitialTab: AdminTab =
    initialTab && VALID_ADMIN_TABS.includes(initialTab as AdminTab) ? (initialTab as AdminTab) : 'overview';
  const [tab, setTab] = useState<AdminTab>(resolvedInitialTab);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');

  // Expanded per-user security/recovery drawer
  const [expandedUserId, setExpandedUserId] = useState<number | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editKairosId, setEditKairosId] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [forcePwChange, setForcePwChange] = useState(true);
  const [editPromo, setEditPromo] = useState('');
  const [editKlass, setEditKlass] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);
  const [userBusy, setUserBusy] = useState(false);

  // Settings
  const [announcement, setAnnouncement] = useState(bootstrap.announcement);
  const [signupOpen, setSignupOpen] = useState(bootstrap.signup_open);
  const [signupCode, setSignupCode] = useState('');
  const [requireManualApproval, setRequireManualApproval] = useState(Boolean(bootstrap.require_manual_approval));
  const [surveyOpen, setSurveyOpen] = useState(Boolean(bootstrap.survey_open));
  const [aiOn, setAiOn] = useState(bootstrap.ai_enabled);
  const [aiLimit, setAiLimit] = useState(String(bootstrap.ai_limit));

  // Create promo & Class Roster
  const [pLevel, setPLevel] = useState('L1');
  const [pFiliere, setPFiliere] = useState(bootstrap.filieres[0]?.code || 'GLAR');
  const [pName, setPName] = useState('');
  const [pClasses, setPClasses] = useState('A');
  const [pLogo, setPLogo] = useState<File | null>(null);
  const [editingRosterCode, setEditingRosterCode] = useState<string | null>(null);
  const [editingRosterClass, setEditingRosterClass] = useState<string>('');
  const [rosterEntries, setRosterEntries] = useState<Array<{ kairos_id: string; email: string }>>([]);
  const [quickKairos, setQuickKairos] = useState('');
  const [quickEmail, setQuickEmail] = useState('');
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkMode, setBulkMode] = useState<'single' | 'columns'>('single');
  const [bulkSingleText, setBulkSingleText] = useState('');
  const [bulkKairosText, setBulkKairosText] = useState('');
  const [bulkEmailsText, setBulkEmailsText] = useState('');
  const [rosterBusy, setRosterBusy] = useState(false);
  const [editingPromoClassesCode, setEditingPromoClassesCode] = useState<string | null>(null);
  const [promoClassesDraft, setPromoClassesDraft] = useState('');
  const [promoBusyCode, setPromoBusyCode] = useState<string | null>(null);
  const [creatingPromo, setCreatingPromo] = useState(false);

  // Create subject / filiere
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sHue, setSHue] = useState('0');
  const [sSemester, setSSemester] = useState('S1');
  const [fCode, setFCode] = useState('');
  const [fName, setFName] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingAnn, setSavingAnn] = useState(false);
  const [creatingSubj, setCreatingSubj] = useState(false);
  const [creatingFiliere, setCreatingFiliere] = useState(false);
  const [secBusy, setSecBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Security / Backup
  const [secPw, setSecPw] = useState('');
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreFeedback, setRestoreFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  const load = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
      if (typeof res.signup_open === 'boolean') setSignupOpen(res.signup_open);
      if (typeof res.signup_code === 'string') setSignupCode(res.signup_code);
      if (typeof res.require_manual_approval === 'boolean') setRequireManualApproval(res.require_manual_approval);
      if (typeof res.survey_open === 'boolean') setSurveyOpen(res.survey_open);
      if (typeof res.ai_on === 'boolean') setAiOn(res.ai_on);
      if (typeof res.ai_limit === 'number') setAiLimit(String(res.ai_limit));
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      if (!silent) setRefreshing(false);
    }
  };

  useEffect(() => {
    load(true);
    setAnnouncement(bootstrap.announcement);
    const activePromo = bootstrap.promotions.find((p) => p.code === bootstrap.space);
    setSSemester(getDefaultSemesterForLevel(activePromo?.level));
  }, [bootstrap.space]);

  useEffect(() => {
    if (initialTab && VALID_ADMIN_TABS.includes(initialTab as AdminTab)) {
      setTab(initialTab as AdminTab);
      load(true);
    }
  }, [initialTab]);

  if (!data) return <div className="estm-card h-64 animate-pulse" />;

  const BOOTSTRAP_SENSITIVE_ACTIONS = new Set([
    'student_validate',
    'staff_validate',
    'set_promo',
    'set_class',
    'set_manager',
    'set_role',
    'del_user',
    'set_journal_poster',
  ]);

  const userAction = async (id: number, body: Record<string, unknown>, successMsg?: string) => {
    const actionName = String(body.action || '');
    setUserBusy(true);
    try {
      const res = await apiFetch<{ ok?: boolean; message?: string }>(`/api/admin/users/${id}`, {
        method: 'POST',
        body,
      });
      if (successMsg || res.message) {
        onToast(successMsg || res.message || 'Action effectuée.');
      }
      if (BOOTSTRAP_SENSITIVE_ACTIONS.has(actionName)) {
        await Promise.all([load(true), onRefreshBootstrap()]);
      } else {
        await load(true);
      }
      return true;
    } catch (ex) {
      onToast((ex as Error).message, 'err');
      return false;
    } finally {
      setUserBusy(false);
    }
  };

  const openUserDrawer = (u: User) => {
    if (expandedUserId === u.id) {
      setExpandedUserId(null);
      setConfirmDeleteUserId(null);
      return;
    }
    const targetPromo = u.level || bootstrap.promotions[0]?.code || '';
    const promoObj = bootstrap.promotions.find((p) => p.code === targetPromo);
    const promoClasses = promoObj?.classes || [];
    const nextKlass = promoClasses.length > 0 ? (promoClasses.includes(u.klass) ? u.klass : promoClasses[0]) : '';
    setExpandedUserId(u.id);
    setConfirmDeleteUserId(null);
    setEditEmail(u.email);
    setEditKairosId(u.kairos_id || '');
    setEditPassword('');
    setForcePwChange(true);
    setEditPromo(targetPromo);
    setEditKlass(nextKlass);
  };

  const pendingStaff = data.users.filter((u) => u.role === 'staff' && u.staff_ok === 0);
  const pendingStudents = data.users.filter((u) => u.pending_approval === 1 && u.status === 'active');

  const filteredUsers = data.users.filter((u) => {
    if (userFilter === 'pending' && !(u.pending_approval === 1 || (u.role === 'staff' && u.staff_ok === 0))) {
      return false;
    }
    if (userFilter === 'students' && u.role !== 'student') return false;
    if (userFilter === 'managers' && u.role !== 'manager') return false;
    if (userFilter === 'staff' && u.role !== 'staff') return false;
    if (userFilter === 'restricted' && u.status === 'active') return false;

    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.kairos_id || '').toLowerCase().includes(q) ||
      u.level.toLowerCase().includes(q) ||
      (u.klass || '').toLowerCase().includes(q)
    );
  });

  const rosterByCode = new Map((data.promo_rosters || []).map((r) => [r.code, r]));
  const editingRoster = editingRosterCode ? rosterByCode.get(editingRosterCode) : undefined;
  const editingClassList = editingRoster?.classes || [];
  const activeClassRoster =
    editingClassList.find((c) => c.name === editingRosterClass) || editingClassList[0];

  const loadClassDraft = (cls: ClassRosterInfo | undefined) => {
    setEditingRosterClass(cls?.name || 'A');
    const entries = dedupeValidRosterEntries(
      (cls?.entries || []).map((e) => ({ kairos_id: e.kairos_id, email: e.email }))
    );
    setRosterEntries(entries);
    setBulkSingleText(entries.map((e) => `${e.kairos_id} ${e.email}`).join('\n'));
    setBulkKairosText(entries.map((e) => e.kairos_id).join('\n'));
    setBulkEmailsText(entries.map((e) => e.email).join('\n'));
    setQuickKairos('');
    setQuickEmail('');
    setShowBulkPaste(false);
  };

  const openRosterEditor = (code: string, className?: string) => {
    const r = rosterByCode.get(code);
    setEditingRosterCode(code);
    const cls =
      (className ? r?.classes?.find((c) => c.name === className) : undefined) || r?.classes?.[0];
    loadClassDraft(cls);
  };

  const renderResetCard = (r: ResetRow, showCancel: boolean) => {
    const resetMsg = buildResetMessage(r);
    const gmailHref = buildGmailComposeUrl(
      r.user_email,
      'Code de réinitialisation ESTM Entraide',
      resetMsg
    );
    const mailtoHref = `mailto:${encodeURIComponent(r.user_email)}?subject=${encodeURIComponent(
      'Code de réinitialisation ESTM Entraide'
    )}&body=${encodeURIComponent(resetMsg)}`;
    const scopeText =
      r.user_role === 'staff'
        ? 'Responsable Pôle'
        : [r.user_promo, r.user_klass ? `Classe ${r.user_klass}` : ''].filter(Boolean).join(' · ');

    return (
      <div
        key={r.user_id}
        className="estm-card-soft flex flex-col gap-3 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between min-w-0"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm text-[var(--ink)]">{r.user_name}</strong>
            {scopeText && (
              <span className="rounded-md bg-[var(--paper)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-2)]">
                {scopeText}
              </span>
            )}
            <span className="rounded-md bg-[var(--blue-soft)] px-2.5 py-0.5 font-mono text-sm font-extrabold text-[var(--blue)]">
              {r.code_plain}
            </span>
          </div>
          <div className="text-[var(--ink-2)] font-mono break-all sm:truncate">{r.user_email}</div>
          <div className="text-[11px] text-[var(--ink-3)] tabular-nums">
            {r.created_at ? `Demandé ${frDateTime(r.created_at)} · ` : ''}Expire {frDateTime(r.expires_at)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <a
            href={gmailHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--blue)] px-3 py-1.5 font-bold text-white hover:opacity-90 whitespace-nowrap"
          >
            <Mail className="h-3.5 w-3.5" /> Envoyer via Gmail <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
          <a
            href={mailtoHref}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 font-semibold text-[var(--ink)] hover:border-[var(--blue)] whitespace-nowrap"
          >
            App Mail
          </a>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(r.code_plain);
              onToast(`Code ${r.code_plain} copié.`);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> Code
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(resetMsg);
              onToast('Message prérempli copié.');
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> Message
          </button>
          <button
            type="button"
            disabled={userBusy}
            onClick={() => userAction(r.user_id, { action: 'reset_issue' }, `Nouveau code généré pour ${r.user_name}.`)}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
            title="Générer un nouveau code"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Réémettre
          </button>
          {showCancel && (
            <button
              type="button"
              disabled={userBusy}
              onClick={() => userAction(r.user_id, { action: 'reset_cancel' }, 'Demande de réinitialisation annulée.')}
              className="rounded-xl px-2.5 py-1.5 font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] whitespace-nowrap cursor-pointer"
            >
              Annuler
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Administration ESTM</h1>
          <p className="text-sm text-[var(--ink-2)]">
            Supervision totale des comptes, sécurité, promotions, matières, réinitialisations et sauvegardes.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3.5 py-2 text-xs font-bold text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />{' '}
          {refreshing ? 'Actualisation...' : 'Actualiser'}
        </button>
      </div>

      <div className="estm-no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {([
          ['overview', "Vue d'ensemble"],
          ['users', `Membres (${data.users.length})`],
          ['resets', `Codes MDP (${data.resets.length})`],
          ['promos', `Promotions (${bootstrap.promotions.length})`],
          ['subjects', `Matières (${bootstrap.subjects.length})`],
          ['settings', 'Paramètres & IA'],
          ['security', 'Sécurité & Audit'],
        ] as Array<[AdminTab, string]>).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`min-h-[38px] shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              tab === k ? 'bg-[var(--blue)] text-white shadow-xs' : 'estm-card text-[var(--ink-2)] hover:text-[var(--ink)]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {[
              ['Membres', data.stats.users],
              ['Publications', data.stats.posts],
              ['Messages', data.stats.messages],
              ['Groupes', data.stats.groups],
              ['Promotions', data.stats.promotions],
              ['Matières (espace)', bootstrap.subjects.length],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="estm-card min-w-0 p-3.5 sm:p-4">
                <div className="text-xs font-semibold text-[var(--ink-3)] truncate">{lbl}</div>
                <div className="mt-1 font-display text-2xl font-extrabold tabular-nums">{val}</div>
              </div>
            ))}
          </div>

          {data.resets.length > 0 && (
            <div className="estm-card p-5 space-y-3 border-[var(--blue)] bg-[var(--blue-soft)]/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-[var(--ink)]">
                  <KeyRound className="h-4 w-4 text-[var(--blue)]" /> Demandes de réinitialisation actives ({data.resets.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('resets')}
                  className="text-xs font-bold text-[var(--blue)] hover:underline cursor-pointer"
                >
                  Ouvrir l’onglet Codes MDP
                </button>
              </div>
              <p className="text-xs text-[var(--ink-2)]">
                L’étudiant reçoit automatiquement son code par Gmail lorsque SMTP est actif. En cas de souci, clique sur{' '}
                <strong>Envoyer via Gmail</strong> pour ouvrir un message prérempli.
              </p>
              <div className="space-y-2">{data.resets.map((r) => renderResetCard(r, true))}</div>
            </div>
          )}

          {pendingStudents.length > 0 && (
            <div className="estm-card p-5 space-y-3 border-[var(--blue)]">
              <h2 className="font-display text-base font-bold">
                Étudiants en attente de validation ({pendingStudents.length})
              </h2>
              <div className="space-y-2">
                {pendingStudents.map((u) => (
                  <div key={u.id} className="estm-card-soft flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0 break-words">
                      <strong>{u.name}</strong> (<span className="break-all">{u.email}</span>) · <strong>{u.level}</strong>{' '}
                      {u.klass ? `Classe ${u.klass}` : ''}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => userAction(u.id, { action: 'student_validate' }, `${u.name} validé(e).`)}
                        className="rounded-lg bg-[var(--ok)] px-3 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => userAction(u.id, { action: 'student_reject' }, `Inscription de ${u.name} refusée.`)}
                        className="rounded-lg bg-[var(--bad)] px-3 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pendingStaff.length > 0 && (
            <div className="estm-card p-5 space-y-3 border-[var(--gold)]">
              <h2 className="font-display text-base font-bold">
                Responsables en attente de validation ({pendingStaff.length})
              </h2>
              <div className="space-y-2">
                {pendingStaff.map((u) => (
                  <div key={u.id} className="estm-card-soft flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0 break-words">
                      <strong>{u.name}</strong> (<span className="break-all">{u.email}</span>) · Pôle {DESK_LABELS[u.staff_role] || u.staff_role}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => userAction(u.id, { action: 'staff_validate' }, `${u.name} validé(e).`)}
                        className="rounded-lg bg-[var(--ok)] px-3 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        disabled={userBusy}
                        onClick={() => userAction(u.id, { action: 'staff_reject' }, `Compte ${u.name} refusé.`)}
                        className="rounded-lg bg-[var(--bad)] px-3 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAnn(true);
              try {
                await apiFetch('/api/admin/settings', { method: 'POST', body: { announcement } });
                onToast('Annonce mise à jour.');
                await onRefreshBootstrap();
              } catch (ex) {
                onToast((ex as Error).message, 'err');
              } finally {
                setSavingAnn(false);
              }
            }}
            className="estm-card p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold">Annonce de l’espace ({bootstrap.space})</h2>
            <textarea
              className="estm-input min-h-[80px]"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
            />
            <button type="submit" disabled={savingAnn} className="estm-btn-primary px-5 py-2 text-xs cursor-pointer">
              {savingAnn ? 'Enregistrement...' : 'Enregistrer l’annonce'}
            </button>
          </form>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="estm-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'Tous'],
                ['pending', `En attente (${pendingStudents.length + pendingStaff.length})`],
                ['students', 'Étudiants'],
                ['managers', 'Délégués'],
                ['staff', 'Responsables'],
                ['restricted', 'Suspendus / Bannis'],
              ] as Array<[UserFilter, string]>).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setUserFilter(k)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    userFilter === k
                      ? 'bg-[var(--blue)] text-white'
                      : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <input
              className="estm-input !py-1.5 !text-xs w-full sm:w-64"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Filtrer par nom, e-mail, Kairos, promo..."
            />
          </div>

          <div className="space-y-2.5">
            {filteredUsers.length === 0 ? (
              <div className="estm-card p-6 text-center text-sm text-[var(--ink-3)]">
                Aucun membre ne correspond à ce filtre.
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isExpanded = expandedUserId === u.id;
                const selectedPromoObj = bootstrap.promotions.find((p) => p.code === editPromo);
                return (
                  <div key={u.id} className="estm-card p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-sm text-[var(--ink)]">{u.name}</strong>
                          <span className="rounded-md bg-[var(--paper-2)] px-2 py-0.5 font-bold">
                            {ROLE_LABELS[u.role] || u.role}
                            {u.role === 'staff' && u.staff_role ? ` · ${DESK_LABELS[u.staff_role] || u.staff_role}` : ''}
                          </span>
                          {u.role !== 'staff' && (
                            <span className="rounded-md bg-[var(--blue-soft)] px-2 py-0.5 font-bold text-[var(--blue)]">
                              {u.level} {u.klass}
                            </span>
                          )}
                          {u.kairos_id && (
                            <span className="rounded-md bg-[var(--paper-2)] px-2 py-0.5 font-mono font-semibold text-[var(--ink-2)]">
                              Kairos : {u.kairos_id}
                            </span>
                          )}
                          {(u.pending_approval === 1 || (u.role === 'staff' && u.staff_ok === 0)) && (
                            <span className="rounded-md bg-[var(--gold-soft)] px-2 py-0.5 font-bold text-[var(--s7)]">
                              En attente
                            </span>
                          )}
                          {u.must_change_password === 1 && (
                            <span className="rounded-md bg-[var(--blue-soft)] px-2 py-0.5 font-bold text-[var(--blue)]">
                              MDP temporaire
                            </span>
                          )}
                          {u.status !== 'active' && (
                            <span className="rounded-md bg-[var(--bad-soft)] px-2 py-0.5 font-bold text-[var(--bad)]">
                              {u.status === 'suspended' ? 'Suspendu' : 'Banni'}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[var(--ink-3)] break-all sm:truncate">{u.email}</div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {u.pending_approval === 1 && (
                          <button
                            type="button"
                            disabled={userBusy}
                            onClick={() => userAction(u.id, { action: 'student_validate' }, `${u.name} validé(e).`)}
                            className="rounded-lg bg-[var(--ok)] px-2.5 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                          >
                            Valider
                          </button>
                        )}
                        {u.role === 'staff' && u.staff_ok === 0 && (
                          <button
                            type="button"
                            disabled={userBusy}
                            onClick={() => userAction(u.id, { action: 'staff_validate' }, `${u.name} validé(e).`)}
                            className="rounded-lg bg-[var(--ok)] px-2.5 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-55"
                          >
                            Valider pôle
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={userBusy}
                          onClick={() =>
                            userAction(
                              u.id,
                              { action: 'reset_issue' },
                              `Code de réinitialisation généré pour ${u.name}.`
                            ).then((ok) => {
                              if (ok) setTab('resets');
                            })
                          }
                          className="rounded-lg bg-[var(--paper-2)] px-2.5 py-1.5 font-semibold hover:text-[var(--blue)] whitespace-nowrap cursor-pointer disabled:opacity-55"
                        >
                          Code MDP
                        </button>
                        {u.id !== bootstrap.user?.id && (
                          <button
                            type="button"
                            onClick={() => openUserDrawer(u)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-bold whitespace-nowrap cursor-pointer ${
                              isExpanded
                                ? 'bg-[var(--blue)] text-white'
                                : 'border border-[var(--line-2)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--blue)]'
                            }`}
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Gérer / Sécuriser</span>
                            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="rounded-2xl border border-[var(--line-2)] bg-[var(--paper-2)]/55 p-4 space-y-4">
                        <div className="grid gap-4 lg:grid-cols-2">
                          {/* Change Email & Kairos ID manually */}
                          <div className="space-y-3">
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                await userAction(u.id, { action: 'admin_set_email', email: editEmail }, 'Adresse e-mail mise à jour.');
                              }}
                              className="estm-card p-3.5 space-y-2.5"
                            >
                              <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                                <Mail className="h-3.5 w-3.5 text-[var(--blue)]" />
                                Modifier l’adresse e-mail du compte
                              </div>
                              <p className="text-[11px] text-[var(--ink-3)]">
                                Utile si l’adresse a été piratée ou mal saisie. Révoque immédiatement les sessions actives.
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="email"
                                  required
                                  className="estm-input flex-1 min-w-0 sm:min-w-[200px] !py-1.5 !text-xs font-mono"
                                  value={editEmail}
                                  onChange={(e) => setEditEmail(e.target.value)}
                                  placeholder="etudiant@exemple.com"
                                />
                                <button
                                  type="submit"
                                  disabled={userBusy}
                                  className="estm-btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                                >
                                  Mettre à jour e-mail
                                </button>
                              </div>
                            </form>

                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                await userAction(
                                  u.id,
                                  { action: 'admin_set_kairos', kairos_id: editKairosId },
                                  'Identifiant Kairos mis à jour.'
                                );
                              }}
                              className="estm-card p-3.5 space-y-2"
                            >
                              <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                                <KeyRound className="h-3.5 w-3.5 text-[var(--blue)]" />
                                Identifiant Kairos du compte
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <input
                                  type="text"
                                  className="estm-input flex-1 min-w-0 sm:min-w-[180px] !py-1.5 !text-xs font-mono"
                                  value={editKairosId}
                                  onChange={(e) => setEditKairosId(e.target.value)}
                                  placeholder="Ex. 202401234"
                                />
                                <button
                                  type="submit"
                                  disabled={userBusy}
                                  className="rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-bold hover:border-[var(--blue)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
                                >
                                  Enregistrer Kairos
                                </button>
                              </div>
                            </form>
                          </div>

                          {/* Change Password manually (hacked recovery) */}
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const ok = await userAction(u.id, {
                                action: 'admin_set_password',
                                password: editPassword,
                                force_change: forcePwChange,
                              });
                              if (ok) setEditPassword('');
                            }}
                            className="estm-card p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
                                <ShieldAlert className="h-3.5 w-3.5 text-[var(--blue)]" />
                                Définir un nouveau mot de passe (compte piraté)
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditPassword(generateStrongTempPassword())}
                                className="text-[11px] font-bold text-[var(--blue)] hover:underline cursor-pointer shrink-0"
                              >
                                Générer
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                required
                                className="estm-input flex-1 min-w-0 sm:min-w-[180px] !py-1.5 !text-xs font-mono"
                                value={editPassword}
                                onChange={(e) => setEditPassword(e.target.value)}
                                placeholder="Min. 8 car. (lettre + chiffre)"
                              />
                              {editPassword && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(editPassword);
                                    onToast('Mot de passe temporaire copié.');
                                  }}
                                  className="rounded-xl border border-[var(--line-2)] px-2.5 py-1.5 font-semibold hover:text-[var(--blue)] cursor-pointer"
                                  title="Copier le mot de passe"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="submit"
                                disabled={userBusy}
                                className="estm-btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                              >
                                Appliquer MDP
                              </button>
                            </div>
                            <label className="flex items-center gap-2 text-[11px] font-medium text-[var(--ink-2)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={forcePwChange}
                                onChange={(e) => setForcePwChange(e.target.checked)}
                                className="h-3.5 w-3.5 accent-[var(--blue)]"
                              />
                              Exiger le choix d’un mot de passe personnel à la prochaine connexion
                            </label>
                          </form>
                        </div>

                        {u.role !== 'admin' && u.role !== 'staff' && (
                          <div className="estm-card p-3.5 flex flex-wrap items-end gap-3">
                            <div className="w-full sm:w-auto">
                              <label className="mb-1 block text-[11px] font-bold text-[var(--ink-2)]">Promotion</label>
                              <select
                                className="estm-input w-full sm:!w-auto !py-1.5 !text-xs"
                                value={editPromo}
                                onChange={(e) => {
                                  const nextPromo = e.target.value;
                                  setEditPromo(nextPromo);
                                  const obj = bootstrap.promotions.find((p) => p.code === nextPromo);
                                  setEditKlass(obj?.classes[0] || '');
                                }}
                              >
                                {bootstrap.promotions.map((p) => (
                                  <option key={p.code} value={p.code}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {selectedPromoObj && selectedPromoObj.classes.length >= 2 && (
                              <div className="w-full sm:w-auto">
                                <label className="mb-1 block text-[11px] font-bold text-[var(--ink-2)]">Classe</label>
                                <select
                                  className="estm-input w-full sm:!w-auto !py-1.5 !text-xs"
                                  value={
                                    selectedPromoObj.classes.includes(editKlass)
                                      ? editKlass
                                      : selectedPromoObj.classes[0]
                                  }
                                  onChange={(e) => setEditKlass(e.target.value)}
                                >
                                  {selectedPromoObj.classes.map((c) => (
                                    <option key={c} value={c}>
                                      Classe {c}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <button
                              type="button"
                              disabled={userBusy}
                              onClick={() => {
                                const hasMulti = (selectedPromoObj?.classes.length || 0) >= 2;
                                const nextKlass = hasMulti
                                  ? selectedPromoObj?.classes.includes(editKlass)
                                    ? editKlass
                                    : selectedPromoObj?.classes[0] || ''
                                  : selectedPromoObj?.classes[0] || '';
                                void userAction(
                                  u.id,
                                  { action: 'set_promo', level: editPromo, promo: editPromo, klass: nextKlass },
                                  `Affectation mise à jour vers ${editPromo}${hasMulti && nextKlass ? ` ${nextKlass}` : ''}.`
                                );
                              }}
                              className="rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3.5 py-1.5 font-bold hover:border-[var(--blue)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer disabled:opacity-55"
                            >
                              {(selectedPromoObj?.classes.length || 0) >= 2
                                ? 'Enregistrer promotion / classe'
                                : 'Enregistrer promotion'}
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={userBusy}
                              onClick={() => userAction(u.id, { action: 'revoke_session' })}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 font-semibold hover:border-[var(--blue)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
                            >
                              <LogOut className="h-3.5 w-3.5" /> Déconnecter ce compte
                            </button>

                            {u.role !== 'admin' && (
                              <button
                                type="button"
                                disabled={userBusy}
                                onClick={() => userAction(u.id, { action: 'set_journal_poster' }, 'Droit Journal mis à jour.')}
                                className={`rounded-xl px-3 py-1.5 font-semibold whitespace-nowrap cursor-pointer ${
                                  u.journal_poster ? 'bg-[var(--ok-soft)] text-[var(--ok)]' : 'bg-[var(--paper)] border border-[var(--line-2)]'
                                }`}
                              >
                                Journal {u.journal_poster ? '✓' : ''}
                              </button>
                            )}

                            {(u.role === 'student' || u.role === 'manager') && (
                              <button
                                type="button"
                                disabled={userBusy}
                                onClick={() => userAction(u.id, { action: 'set_manager' }, 'Rôle délégué mis à jour.')}
                                className="rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 font-semibold hover:border-[var(--blue)] whitespace-nowrap cursor-pointer"
                              >
                                {u.role === 'manager' ? 'Retirer délégué' : 'Nommer délégué'}
                              </button>
                            )}

                            {u.status === 'active' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={userBusy}
                                  onClick={() =>
                                    userAction(
                                      u.id,
                                      { action: 'suspend', days: 7, reason: 'Mesure de sécurité' },
                                      `${u.name} suspendu(e) 7 jours.`
                                    )
                                  }
                                  className="rounded-xl bg-[var(--gold-soft)] px-3 py-1.5 font-semibold text-[var(--s7)] whitespace-nowrap cursor-pointer"
                                >
                                  Suspendre 7j
                                </button>
                                <button
                                  type="button"
                                  disabled={userBusy}
                                  onClick={() =>
                                    userAction(
                                      u.id,
                                      { action: 'ban', reason: 'Compte bloqué par sécurité' },
                                      `${u.name} bloqué(e).`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--bad-soft)] px-3 py-1.5 font-semibold text-[var(--bad)] whitespace-nowrap cursor-pointer"
                                >
                                  <Ban className="h-3.5 w-3.5" /> Bloquer / Bannir
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={userBusy}
                                onClick={() => userAction(u.id, { action: 'restore' }, `${u.name} réactivé(e).`)}
                                className="rounded-xl bg-[var(--ok-soft)] px-3 py-1.5 font-semibold text-[var(--ok)] whitespace-nowrap cursor-pointer"
                              >
                                Réactiver le compte
                              </button>
                            )}
                          </div>

                          <div>
                            {confirmDeleteUserId === u.id ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={userBusy}
                                  onClick={async () => {
                                    const ok = await userAction(u.id, { action: 'del_user' }, `Compte ${u.name} supprimé.`);
                                    if (ok) {
                                      setExpandedUserId(null);
                                      setConfirmDeleteUserId(null);
                                    }
                                  }}
                                  className="rounded-xl bg-[var(--bad)] px-3 py-1.5 font-bold text-white whitespace-nowrap cursor-pointer"
                                >
                                  Confirmer suppression
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 font-semibold cursor-pointer"
                                >
                                  Annuler
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] whitespace-nowrap cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Supprimer
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'resets' && (
        <div className="estm-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <KeyRound className="h-4 w-4 text-[var(--blue)]" /> Codes de réinitialisation actifs
              </h2>
              <p className="text-xs text-[var(--ink-3)]">
                Envoi automatique par Gmail lorsqu’un membre clique sur « Mot de passe oublié ? », avec assistance
                manuelle via Gmail ci-dessous en cas de problème.
              </p>
            </div>
          </div>
          {data.resets.length === 0 ? (
            <p className="py-4 text-sm text-[var(--ink-3)]">Aucune demande de réinitialisation en attente.</p>
          ) : (
            <div className="space-y-2">{data.resets.map((r) => renderResetCard(r, true))}</div>
          )}
        </div>
      )}

      {tab === 'promos' && (
        <div className="space-y-5">
          {editingRoster &&
            (() => {
              const singleParsed = showBulkPaste && bulkMode === 'single' ? parseSingleLineRoster(bulkSingleText) : null;
              const columnsParsed =
                showBulkPaste && bulkMode === 'columns'
                  ? parseBulkRosterPairs(bulkKairosText, bulkEmailsText)
                  : null;
              const bulkParsed = singleParsed || columnsParsed;
              const baseEntries = dedupeValidRosterEntries(
                bulkParsed ? bulkParsed.entries : rosterEntries
              );
              const pendingK = normalizeRosterKairos(quickKairos);
              const pendingEm = normalizeRosterEmail(quickEmail);
              const pendingCanon = canonicalRosterEmail(pendingEm);
              const pendingIsValid = pendingK.length >= 2 && isValidRosterEmailClient(pendingEm);
              const pendingIsUnique =
                pendingIsValid &&
                !baseEntries.some(
                  (x) =>
                    normalizeRosterKairos(x.kairos_id) === pendingK ||
                    canonicalRosterEmail(x.email) === pendingCanon
                );
              const autoClassEffectif = baseEntries.length + (pendingIsUnique ? 1 : 0);

              return (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const klassName = activeClassRoster?.name || editingRosterClass || 'A';
                    let entriesToSave = [...baseEntries];
                    if (pendingK || pendingEm) {
                      if (!pendingIsValid) {
                        onToast(
                          'Complète l’identifiant Kairos (2 car. min.) et une adresse e-mail valide avant d’enregistrer.',
                          'err'
                        );
                        return;
                      }
                      if (pendingIsUnique) {
                        entriesToSave = [...entriesToSave, { kairos_id: pendingK, email: pendingEm }];
                      }
                      setQuickKairos('');
                      setQuickEmail('');
                    }
                    entriesToSave = dedupeValidRosterEntries(entriesToSave);
                    setRosterEntries(entriesToSave);
                    if (showBulkPaste) {
                      setShowBulkPaste(false);
                    }
                    setRosterBusy(true);
                    try {
                      const res = await apiFetch<{
                        ok: boolean;
                        klass: string;
                        saved_count: number;
                        invalid_entries: string[];
                        duplicate_count: number;
                        max_students: number;
                      }>('/api/admin/promos', {
                        method: 'POST',
                        body: {
                          action: 'set_roster',
                          code: editingRoster.code,
                          klass: klassName,
                          max_students: entriesToSave.length,
                          entries: entriesToSave,
                        },
                      });
                      const warnParts: string[] = [];
                      if (res.invalid_entries.length > 0) {
                        warnParts.push(`${res.invalid_entries.length} ligne(s) invalide(s) ignorée(s)`);
                      }
                      if (res.duplicate_count > 0) {
                        warnParts.push(`${res.duplicate_count} doublon(s) retiré(s)`);
                      }
                      onToast(
                        `${editingRoster.name} · Classe ${res.klass} : effectif ${res.max_students}, ${res.saved_count} étudiant(s) enregistré(s)${warnParts.length ? ` (${warnParts.join(', ')})` : ''}.`
                      );
                      await Promise.all([load(true), onRefreshBootstrap()]);
                    } catch (ex) {
                      onToast((ex as Error).message, 'err');
                    } finally {
                      setRosterBusy(false);
                    }
                  }}
                  className="estm-card p-5 space-y-4 border-[var(--blue)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold">
                        Effectif, E-mails & Identifiants Kairos — {editingRoster.name}
                        {activeClassRoster ? ` · Classe ${activeClassRoster.name}` : ''}
                      </h2>
                      <p className="text-xs text-[var(--ink-2)]">
                        Inscrits actuels : <strong>{activeClassRoster?.registered_count ?? 0}</strong> · Effectif de la classe :{' '}
                        <strong>{autoClassEffectif}</strong> · Places restantes :{' '}
                        <strong>{activeClassRoster?.remaining_slots ?? '—'}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingRosterCode(null)}
                      className="rounded-lg border border-[var(--line-2)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Fermer
                    </button>
                  </div>

                  {editingClassList.length >= 2 && (
                    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-3">
                      <span className="text-xs font-bold text-[var(--ink-2)]">Choisir la classe :</span>
                      {editingClassList.map((cls) => {
                        const isSelected = cls.name === (activeClassRoster?.name || editingRosterClass);
                        return (
                          <button
                            key={cls.name}
                            type="button"
                            onClick={() => loadClassDraft(cls)}
                            className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-[var(--blue)] text-white'
                                : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                            }`}
                          >
                            Classe {cls.name} ({cls.entries.length}/{cls.max_students || cls.entries.length || 0})
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid gap-4 md:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-bold">Effectif de la classe</label>
                      <input
                        type="number"
                        readOnly
                        aria-readonly="true"
                        className="estm-input bg-[var(--paper-2)] font-bold tabular-nums cursor-default"
                        value={autoClassEffectif}
                      />
                      <p className="mt-1 text-[11px] text-[var(--ink-3)]">
                        Calculé automatiquement : 1 identifiant Kairos + 1 e-mail sur une même ligne = 1 étudiant valide.
                      </p>
                    </div>

                    <div className="md:col-span-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold">
                          Ajouter un étudiant (Identifiant Kairos + Adresse e-mail)
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (!showBulkPaste) {
                              setBulkSingleText(rosterEntries.map((e) => `${e.kairos_id} ${e.email}`).join('\n'));
                              setBulkKairosText(rosterEntries.map((e) => e.kairos_id).join('\n'));
                              setBulkEmailsText(rosterEntries.map((e) => e.email).join('\n'));
                            }
                            setShowBulkPaste((v) => !v);
                          }}
                          className="text-[11px] font-bold text-[var(--blue)] hover:underline cursor-pointer"
                        >
                          {showBulkPaste ? 'Masquer saisie en bloc' : 'Coller une liste en bloc'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          className="estm-input w-full sm:!w-44 font-mono text-xs"
                          value={quickKairos}
                          onChange={(e) => setQuickKairos(e.target.value)}
                          placeholder="Identifiant Kairos"
                        />
                        <input
                          type="email"
                          className="estm-input flex-1 min-w-0 sm:min-w-[210px] font-mono text-xs"
                          value={quickEmail}
                          onChange={(e) => setQuickEmail(e.target.value)}
                          placeholder="etudiant@gmail.com ou autre e-mail"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!pendingIsValid) {
                              onToast('Saisis un identifiant Kairos (2 car. min.) et une adresse e-mail valide.', 'err');
                              return;
                            }
                            if (!pendingIsUnique) {
                              onToast('Cet identifiant Kairos ou cette adresse e-mail est déjà dans la liste.', 'err');
                              return;
                            }
                            const nextEntries = [...baseEntries, { kairos_id: pendingK, email: pendingEm }];
                            setRosterEntries(nextEntries);
                            setBulkSingleText(nextEntries.map((e) => `${e.kairos_id} ${e.email}`).join('\n'));
                            setBulkKairosText(nextEntries.map((e) => e.kairos_id).join('\n'));
                            setBulkEmailsText(nextEntries.map((e) => e.email).join('\n'));
                            setQuickKairos('');
                            setQuickEmail('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--blue)] bg-[var(--blue-soft)] px-3.5 py-2 text-xs font-bold text-[var(--blue)] hover:opacity-90 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> Ajouter
                        </button>
                      </div>

                      {showBulkPaste && bulkParsed && (
                        <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setBulkSingleText(baseEntries.map((e) => `${e.kairos_id} ${e.email}`).join('\n'));
                                  setBulkMode('single');
                                }}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                  bulkMode === 'single'
                                    ? 'bg-[var(--blue)] text-white'
                                    : 'bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                                }`}
                              >
                                1 ligne = Kairos + E-mail
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBulkKairosText(baseEntries.map((e) => e.kairos_id).join('\n'));
                                  setBulkEmailsText(baseEntries.map((e) => e.email).join('\n'));
                                  setBulkMode('columns');
                                }}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                  bulkMode === 'columns'
                                    ? 'bg-[var(--blue)] text-white'
                                    : 'bg-[var(--paper)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                                }`}
                              >
                                2 colonnes séparées
                              </button>
                            </div>
                            <span className="font-mono text-[11px] font-bold text-[var(--blue)]">
                              {bulkParsed.entries.length} étudiant(s) valides (Kairos + e-mail)
                            </span>
                          </div>

                          {bulkMode === 'single' ? (
                            <div className="space-y-1.5">
                              <p className="text-[11px] text-[var(--ink-2)]">
                                Saisis ou colle une ligne par étudiant contenant son <strong>identifiant Kairos</strong> et son <strong>adresse e-mail</strong> (séparés par espace, tabulation, virgule ou point-virgule). Une ligne incomplète n’est pas comptée.
                              </p>
                              <textarea
                                className="estm-input min-h-[150px] font-mono text-xs"
                                value={bulkSingleText}
                                onChange={(e) => setBulkSingleText(e.target.value)}
                                placeholder={'3505778  antaba805@gmail.com\n3505377  chiekhsam81@gmail.com'}
                              />
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <p className="text-[11px] text-[var(--ink-2)]">
                                Colle chaque colonne séparément : la ligne N des identifiants Kairos est associée à la ligne N des adresses e-mail pour former un étudiant.
                              </p>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--ink-2)]">
                                    <label>Identifiants Kairos</label>
                                    <span className="font-mono">{columnsParsed?.kairosCount ?? 0} saisi(s)</span>
                                  </div>
                                  <textarea
                                    className="estm-input min-h-[140px] font-mono text-xs"
                                    value={bulkKairosText}
                                    onChange={(e) => setBulkKairosText(e.target.value)}
                                    placeholder={'202400101\n202400102\n202400103'}
                                  />
                                </div>
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--ink-2)]">
                                    <label>Adresses e-mail</label>
                                    <span className="font-mono">{columnsParsed?.emailCount ?? 0} saisi(s)</span>
                                  </div>
                                  <textarea
                                    className="estm-input min-h-[140px] font-mono text-xs"
                                    value={bulkEmailsText}
                                    onChange={(e) => setBulkEmailsText(e.target.value)}
                                    placeholder={'awa.diop@gmail.com\nmoussa.ndiaye@estm.edu.sn\nfatou.fall@outlook.com'}
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {(bulkParsed.bad > 0 || bulkParsed.duplicates > 0) && (
                            <p className="text-[11px] font-semibold text-[var(--s7)]">
                              {bulkParsed.bad > 0
                                ? `${bulkParsed.bad} ligne(s) ignorée(s) (identifiant Kairos ou e-mail manquant/invalide). `
                                : ''}
                              {bulkParsed.duplicates > 0
                                ? `${bulkParsed.duplicates} doublon(s) ignoré(s) (un même Kairos ou e-mail ne peut pas compter deux fois).`
                                : ''}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRosterEntries(bulkParsed.entries);
                                setBulkSingleText(
                                  bulkParsed.entries.map((e) => `${e.kairos_id} ${e.email}`).join('\n')
                                );
                                setBulkKairosText(bulkParsed.entries.map((e) => e.kairos_id).join('\n'));
                                setBulkEmailsText(bulkParsed.entries.map((e) => e.email).join('\n'));
                                setShowBulkPaste(false);
                                onToast(
                                  `${bulkParsed.entries.length} étudiant(s) validé(s) (Kairos + e-mail)${bulkParsed.bad > 0 ? ` · ${bulkParsed.bad} ligne(s) incomplète(s) ignorée(s)` : ''}${bulkParsed.duplicates > 0 ? ` · ${bulkParsed.duplicates} doublon(s) ignoré(s)` : ''}. Pense à enregistrer.`,
                                  bulkParsed.entries.length > 0 ? 'ok' : 'err'
                                );
                              }}
                              className="rounded-lg bg-[var(--blue)] px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                            >
                              Appliquer au tableau
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {rosterEntries.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--line)] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[var(--ink-2)]">
                        <span>
                          Étudiants enregistrés pour cette classe ({dedupeValidRosterEntries(rosterEntries).length})
                        </span>
                        <span className="text-[11px] font-normal text-[var(--ink-3)]">
                          1 ligne = 1 identifiant Kairos + 1 adresse e-mail = 1 étudiant
                        </span>
                      </div>
                      <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                        {rosterEntries.map((entry, idx) => {
                          const savedInfo = activeClassRoster?.entries.find(
                            (e) => e.kairos_id === entry.kairos_id && e.email === entry.email
                          );
                          return (
                            <div
                              key={`${entry.kairos_id}-${entry.email}`}
                              className="estm-card-soft flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10px] font-bold text-[var(--ink-3)] w-6 shrink-0">{idx + 1}.</span>
                                <span className="shrink-0 rounded bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--blue)]">
                                  {entry.kairos_id}
                                </span>
                                <span className="font-mono truncate">{entry.email}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {savedInfo?.registered ? (
                                  savedInfo.pending ? (
                                    <span className="rounded bg-[var(--gold-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--s7)]">
                                      En attente
                                    </span>
                                  ) : (
                                    <span className="rounded bg-[var(--ok-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--ok)]">
                                      Inscrit
                                    </span>
                                  )
                                ) : (
                                  <span className="rounded bg-[var(--paper-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-3)]">
                                    Libre
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRosterEntries((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="text-[var(--bad)] hover:opacity-80 cursor-pointer p-0.5"
                                  title="Retirer cet étudiant"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button type="submit" disabled={rosterBusy} className="estm-btn-primary px-5 py-2 text-xs cursor-pointer">
                      {rosterBusy ? 'Enregistrement...' : 'Enregistrer l’effectif et la liste'}
                    </button>
                    <span className="text-xs text-[var(--ink-3)]">
                      {autoClassEffectif} étudiant(s) valide(s) (Kairos + e-mail) · Tous domaines e-mail acceptés
                    </span>
                  </div>
                </form>
              );
            })()}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setCreatingPromo(true);
              try {
                const logo = pLogo ? await imageFileToUploadPayload(pLogo) : undefined;
                await apiFetch('/api/admin/promos', {
                  method: 'POST',
                  body: { action: 'create', level: pLevel, filiere: pFiliere, name: pName, classes: pClasses, logo },
                });
                setPName('');
                setPLogo(null);
                onToast('Promotion ajoutée.');
                await Promise.all([load(true), onRefreshBootstrap()]);
              } catch (ex) {
                onToast((ex as Error).message, 'err');
              } finally {
                setCreatingPromo(false);
              }
            }}
            className="estm-card p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold">Créer une promotion</h2>
            <div className="grid gap-3 sm:grid-cols-4">
              <select className="estm-input" value={pLevel} onChange={(e) => setPLevel(e.target.value)}>
                {['L1', 'L2', 'L3', 'M1', 'M2'].map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
              <select className="estm-input" value={pFiliere} onChange={(e) => setPFiliere(e.target.value)}>
                {bootstrap.filieres.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.code}
                  </option>
                ))}
              </select>
              <input className="estm-input" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Nom (ex. L3 GLAR)" />
              <input
                className="estm-input"
                value={pClasses}
                onChange={(e) => setPClasses(e.target.value)}
                placeholder="Classes (ex. A ou A, B)"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <input type="file" accept="image/*" onChange={(e) => setPLogo(e.target.files?.[0] || null)} className="max-w-full text-xs" />
                <span className="text-[11px] text-[var(--ink-2)]">Logo attribué automatiquement si laissé vide</span>
              </div>
              <button
                type="submit"
                disabled={creatingPromo}
                className="estm-btn-primary inline-flex items-center gap-1 px-4 py-2 text-xs cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> {creatingPromo ? 'Création...' : 'Créer'}
              </button>
            </div>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bootstrap.promotions.map((p) => {
              const r = rosterByCode.get(p.code);
              const maxStu = r?.max_students ?? p.max_students ?? 0;
              const regStu = r?.registered_count ?? p.registered_count ?? 0;
              const rosterLen = r?.allowed_emails.length ?? p.roster_count ?? 0;
              const isEditingClasses = editingPromoClassesCode === p.code;
              const isPromoBusy = promoBusyCode === p.code;
              return (
                <div key={p.code} className="estm-card p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {p.logo && (
                        <img
                          src={p.logo}
                          alt={p.name}
                          className="h-11 w-11 rounded-xl object-cover border border-[var(--line)] bg-white shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{p.name}</div>
                        <div className="text-[11px] text-[var(--ink-3)]">
                          {p.code} · {p.classes.length >= 2 ? `Classes : ${p.classes.join(', ')}` : '1 classe (sans choix)'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isPromoBusy}
                      onClick={async () => {
                        setPromoBusyCode(p.code);
                        try {
                          await apiFetch('/api/admin/promos', {
                            method: 'POST',
                            body: { action: 'delete', code: p.code },
                          });
                          await Promise.all([load(true), onRefreshBootstrap()]);
                        } catch (ex) {
                          onToast((ex as Error).message, 'err');
                        } finally {
                          setPromoBusyCode(null);
                        }
                      }}
                      className="text-[var(--bad)] cursor-pointer shrink-0 disabled:opacity-50"
                      title="Supprimer promotion"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {isEditingClasses && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setPromoBusyCode(p.code);
                        try {
                          await apiFetch('/api/admin/promos', {
                            method: 'POST',
                            body: { action: 'update', code: p.code, classes: promoClassesDraft },
                          });
                          setEditingPromoClassesCode(null);
                          onToast(`Classes mises à jour pour ${p.name}.`);
                          await Promise.all([load(true), onRefreshBootstrap()]);
                        } catch (ex) {
                          onToast((ex as Error).message, 'err');
                        } finally {
                          setPromoBusyCode(null);
                        }
                      }}
                      className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--paper-2)] p-2"
                    >
                      <input
                        className="estm-input !py-1 !text-xs flex-1 min-w-[90px]"
                        value={promoClassesDraft}
                        onChange={(e) => setPromoClassesDraft(e.target.value)}
                        placeholder="Ex. A ou A, B"
                      />
                      <button
                        type="submit"
                        disabled={isPromoBusy}
                        className="rounded-lg bg-[var(--blue)] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-55"
                      >
                        {isPromoBusy ? '...' : 'OK'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPromoClassesCode(null)}
                        className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--ink-2)] cursor-pointer"
                      >
                        Annuler
                      </button>
                    </form>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-[11px]">
                    <span className={maxStu > 0 || rosterLen > 0 ? 'font-semibold text-[var(--ink-2)]' : 'font-semibold text-[var(--s7)]'}>
                      {r?.classes && r.classes.length >= 2
                        ? r.classes
                            .map((c) => `Cl.${c.name}: ${c.entries.length}/${c.max_students || c.entries.length || 0}`)
                            .join(' · ')
                        : maxStu > 0
                          ? `${regStu}/${maxStu} inscrits · ${rosterLen} fiche(s)`
                          : rosterLen > 0
                            ? `${regStu}/${rosterLen} inscrits · ${rosterLen} fiche(s) autorisée(s)`
                            : 'Effectif non défini (0 fiche)'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingClasses) {
                            setEditingPromoClassesCode(null);
                          } else {
                            setEditingPromoClassesCode(p.code);
                            setPromoClassesDraft(p.classes.join(', ') || 'A');
                          }
                        }}
                        className="rounded-lg border border-[var(--line-2)] px-2 py-1 font-semibold text-[var(--ink-2)] hover:text-[var(--blue)] cursor-pointer"
                      >
                        Classes
                      </button>
                      <button
                        type="button"
                        onClick={() => openRosterEditor(p.code)}
                        className="rounded-lg bg-[var(--blue-soft)] px-2.5 py-1 font-bold text-[var(--blue)] hover:opacity-90 cursor-pointer"
                      >
                        Effectif & Kairos
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'subjects' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="estm-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Matières de l’espace ({bootstrap.space})</h2>
            {(() => {
              const activePromo = bootstrap.promotions.find((p) => p.code === bootstrap.space);
              const semOpts = getOrderedSemestersForLevel(activePromo?.level);
              return (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCreatingSubj(true);
                      try {
                        await apiFetch('/api/admin/subjects', {
                          method: 'POST',
                          body: {
                            action: 'create',
                            name: sName,
                            description: sDesc,
                            semester: sSemester,
                            hue: Number(sHue),
                          },
                        });
                        setSName('');
                        setSDesc('');
                        setSSemester(getDefaultSemesterForLevel(activePromo?.level));
                        onToast('Matière ajoutée.');
                        await onRefreshBootstrap();
                      } catch (ex) {
                        onToast((ex as Error).message, 'err');
                      } finally {
                        setCreatingSubj(false);
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <div className="grid gap-2 sm:grid-cols-12">
                      <input
                        className="estm-input sm:col-span-6"
                        required
                        value={sName}
                        onChange={(e) => setSName(e.target.value)}
                        placeholder="Nom de la matière"
                      />
                      <select
                        className="estm-input sm:col-span-4"
                        value={sSemester}
                        onChange={(e) => setSSemester(e.target.value)}
                      >
                        {semOpts.map((opt) => (
                          <option key={opt.value || 'none'} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className="estm-input sm:col-span-2"
                        value={sHue}
                        onChange={(e) => setSHue(e.target.value)}
                      >
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((h) => (
                          <option key={h} value={h}>
                            Couleur {h + 1}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col min-[420px]:flex-row gap-2">
                      <input
                        className="estm-input min-w-0 flex-1"
                        value={sDesc}
                        onChange={(e) => setSDesc(e.target.value)}
                        placeholder="Description courte"
                      />
                      <button type="submit" disabled={creatingSubj} className="estm-btn-primary shrink-0 px-4 py-2 text-xs cursor-pointer">
                        {creatingSubj ? '...' : 'Ajouter'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-1.5">
                    {bootstrap.subjects.map((s) => (
                      <div key={s.id} className="estm-card-soft flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1 break-words">
                          <strong>{s.name}</strong>
                          <span className="ml-2 font-semibold text-[var(--blue)]">
                            {formatSemesterLabel(s.semester)}
                          </span>
                          {s.description && <span className="ml-2 text-[var(--ink-3)]">{s.description}</span>}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`Semestre de ${s.name}`}
                            className="estm-input !w-auto !py-1 !px-2 !text-[11px]"
                            value={(s.semester || '').trim()}
                            onChange={async (e) => {
                              try {
                                await apiFetch('/api/admin/subjects', {
                                  method: 'POST',
                                  body: { action: 'update', id: s.id, semester: e.target.value },
                                });
                                onToast('Semestre mis à jour.');
                                await onRefreshBootstrap();
                              } catch (ex) {
                                onToast((ex as Error).message, 'err');
                              }
                            }}
                          >
                            {semOpts.map((opt) => (
                              <option key={opt.value || 'none'} value={opt.value}>
                                {opt.value || 'Annuel'}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiFetch('/api/admin/subjects', { method: 'POST', body: { action: 'delete', id: s.id } });
                                await onRefreshBootstrap();
                              } catch (ex) {
                                onToast((ex as Error).message, 'err');
                              }
                            }}
                            className="shrink-0 p-1 text-[var(--bad)] cursor-pointer"
                            title="Retirer cette matière"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>

          <div className="estm-card p-5 space-y-4">
            <h2 className="font-display text-base font-bold">Filières ESTM</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setCreatingFiliere(true);
                try {
                  await apiFetch('/api/admin/filieres', {
                    method: 'POST',
                    body: { action: 'create', code: fCode, name: fName },
                  });
                  setFCode('');
                  setFName('');
                  await onRefreshBootstrap();
                } catch (ex) {
                  onToast((ex as Error).message, 'err');
                } finally {
                  setCreatingFiliere(false);
                }
              }}
              className="flex flex-col min-[420px]:flex-row gap-2"
            >
              <input className="estm-input w-full min-[420px]:!w-28 shrink-0" required value={fCode} onChange={(e) => setFCode(e.target.value)} placeholder="Code" />
              <input className="estm-input min-w-0 flex-1" required value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Intitulé" />
              <button type="submit" disabled={creatingFiliere} className="estm-btn-primary shrink-0 px-4 py-2 text-xs cursor-pointer">
                {creatingFiliere ? '...' : 'Ajouter'}
              </button>
            </form>
            <div className="space-y-1.5">
              {bootstrap.filieres.map((f) => (
                <div key={f.code} className="estm-card-soft flex items-center justify-between px-3 py-2 text-xs">
                  <span>
                    <strong>{f.code}</strong> · {f.name}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch('/api/admin/filieres', {
                          method: 'POST',
                          body: { action: 'delete', code: f.code },
                        });
                        await onRefreshBootstrap();
                      } catch (ex) {
                        onToast((ex as Error).message, 'err');
                      }
                    }}
                    className="text-[var(--bad)] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingSettings(true);
            try {
              await apiFetch('/api/admin/settings', {
                method: 'POST',
                body: {
                  signup_open: signupOpen,
                  signup_code: signupCode,
                  require_manual_approval: requireManualApproval,
                  survey_open: surveyOpen,
                  ai_on: aiOn,
                  ai_limit: Number(aiLimit),
                },
              });
              onToast('Paramètres enregistrés.');
              await Promise.all([load(true), onRefreshBootstrap()]);
            } catch (ex) {
              onToast((ex as Error).message, 'err');
            } finally {
              setSavingSettings(false);
            }
          }}
          className="estm-card p-5 space-y-4 max-w-2xl"
        >
          <h2 className="font-display text-base font-bold">Inscriptions, E-mails (SMTP) &amp; Assistant IA</h2>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input type="checkbox" checked={signupOpen} onChange={(e) => setSignupOpen(e.target.checked)} className="h-4 w-4 accent-[var(--blue)]" />
              Inscriptions ouvertes aux nouveaux étudiants &amp; responsables
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={requireManualApproval}
                onChange={(e) => setRequireManualApproval(e.target.checked)}
                className="h-4 w-4 accent-[var(--blue)]"
              />
              Exiger une validation manuelle administrateur (même si l’e-mail et l’ID Kairos correspondent à la promotion)
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={surveyOpen}
                onChange={(e) => setSurveyOpen(e.target.checked)}
                className="h-4 w-4 accent-[var(--blue)]"
              />
              Ouvrir le sondage campus aux membres
            </label>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] p-3.5 text-xs text-[var(--ink-2)] space-y-1">
            <div>
              Envoi automatique des codes de réinitialisation par e-mail (SMTP) :{' '}
              <strong className={bootstrap.smtp_enabled ? 'text-[var(--ok)]' : 'text-[var(--s7)]'}>
                {bootstrap.smtp_enabled ? 'Activé' : 'Non configuré (relais administrateur actif)'}
              </strong>
            </div>
            <p className="text-[11px] text-[var(--ink-3)]">
              À l’inscription, l’adresse e-mail et l’identifiant Kairos sont vérifiés directement dans la promotion de destination.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Code d’inscription global (laisser vide si libre)</label>
            <input className="estm-input max-w-sm" value={signupCode} onChange={(e) => setSignupCode(e.target.value)} placeholder="Optionnel" />
          </div>

          <div className="border-t border-[var(--line)] pt-3 space-y-3">
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input type="checkbox" checked={aiOn} onChange={(e) => setAiOn(e.target.checked)} className="h-4 w-4 accent-[var(--blue)]" />
              Activer l’Assistant IA (matières, questions résolues &amp; ressources)
            </label>
            <div>
              <label className="mb-1 block text-xs font-bold">Limite quotidienne par utilisateur</label>
              <input type="number" min={1} max={200} className="estm-input !w-32" value={aiLimit} onChange={(e) => setAiLimit(e.target.value)} />
            </div>
          </div>

          <button type="submit" disabled={savingSettings} className="estm-btn-primary px-5 py-2.5 text-sm cursor-pointer">
            {savingSettings ? 'Enregistrement...' : 'Enregistrer les paramètres'}
          </button>
        </form>
      )}

      {tab === 'security' && (
        <div className="space-y-5">
          <div className="estm-card p-5 space-y-4">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Shield className="h-4 w-4 text-[var(--blue)]" /> Actions de sécurité & Sauvegarde JSON
            </h2>
            <input
              type="password"
              className="estm-input max-w-sm"
              value={secPw}
              onChange={(e) => setSecPw(e.target.value)}
              placeholder="Ton mot de passe admin pour confirmer"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={secBusy !== null}
                onClick={async () => {
                  setSecBusy('backup');
                  try {
                    const res = await apiFetch<{ backup: unknown }>('/api/admin/backup', {
                      method: 'POST',
                      body: { password: secPw },
                    });
                    const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `estm-entraide-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    onToast('Sauvegarde téléchargée.');
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setSecBusy(null);
                  }
                }}
                className="estm-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> {secBusy === 'backup' ? 'Export...' : 'Télécharger sauvegarde JSON'}
              </button>
              <button
                type="button"
                disabled={secBusy !== null}
                onClick={async () => {
                  setSecBusy('logout_all');
                  try {
                    const res = await apiFetch<{ message: string }>('/api/admin/security', {
                      method: 'POST',
                      body: { action: 'logout_all', password: secPw },
                    });
                    onToast(res.message);
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setSecBusy(null);
                  }
                }}
                className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-semibold hover:border-[var(--blue)] cursor-pointer disabled:opacity-55"
              >
                {secBusy === 'logout_all' ? 'Déconnexion...' : 'Déconnecter tout le monde'}
              </button>
              <button
                type="button"
                disabled={secBusy !== null}
                onClick={async () => {
                  setSecBusy('log_clear');
                  try {
                    const res = await apiFetch<{ message: string }>('/api/admin/security', {
                      method: 'POST',
                      body: { action: 'log_clear', password: secPw },
                    });
                    onToast(res.message);
                    await load(true);
                  } catch (ex) {
                    onToast((ex as Error).message, 'err');
                  } finally {
                    setSecBusy(null);
                  }
                }}
                className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer disabled:opacity-55"
              >
                {secBusy === 'log_clear' ? 'Suppression...' : 'Vider le journal sécurité'}
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Database className="h-4 w-4 text-[var(--blue)] shrink-0" />
                <input
                  type="file"
                  accept=".json,.sqlite,.db,.sqlite3,application/json"
                  onChange={(e) => {
                    setRestoreFile(e.target.files?.[0] || null);
                    setRestoreFeedback(null);
                  }}
                  className="max-w-full text-xs"
                />
                <button
                  type="button"
                  disabled={!restoreFile || restoreBusy}
                  onClick={async () => {
                    if (!restoreFile) return;
                    if (!secPw.trim()) {
                      const msg = 'Saisis d’abord ton mot de passe admin ci-dessus pour confirmer.';
                      setRestoreFeedback({ text: msg, ok: false });
                      onToast(msg, 'err');
                      return;
                    }
                    setRestoreBusy(true);
                    setRestoreFeedback(null);
                    try {
                      const payloadBody = await buildRestoreRequestPayload(restoreFile, { password: secPw });
                      const res = await apiFetch<{ ok: boolean; users_count?: number }>('/api/admin/restore', {
                        method: 'POST',
                        body: payloadBody,
                      });
                      setRestoreFile(null);
                      const msg =
                        typeof res.users_count === 'number'
                          ? `Base restaurée (${res.users_count} compte(s)). Les membres peuvent maintenant se connecter.`
                          : 'Base restaurée avec succès.';
                      setRestoreFeedback({ text: msg, ok: true });
                      onToast(msg);
                      await Promise.all([load(), onRefreshBootstrap()]);
                    } catch (ex) {
                      const msg = (ex as Error).message || 'Impossible de restaurer ce fichier.';
                      setRestoreFeedback({ text: msg, ok: false });
                      onToast(msg, 'err');
                    } finally {
                      setRestoreBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--paper-2)] px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> {restoreBusy ? 'Restauration...' : 'Restaurer sauvegarde'}
                </button>
              </div>
              {restoreFeedback && (
                <div
                  className={`rounded-xl p-2.5 text-xs font-semibold ${
                    restoreFeedback.ok
                      ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                      : 'bg-[var(--bad-soft)] text-[var(--bad)]'
                  }`}
                >
                  {restoreFeedback.text}
                </div>
              )}
              <p className="text-[11px] text-[var(--ink-3)]">
                Importation facultative uniquement depuis cet espace d’administration (aucun téléversement requis au
                démarrage).
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="estm-card min-w-0 p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-sm font-bold">Journal de sécurité ({data.security_log.length})</h3>
              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--line)] text-xs">
                {data.security_log.length === 0 ? (
                  <p className="py-4 text-[var(--ink-3)]">Aucun événement enregistré.</p>
                ) : (
                  data.security_log.map((s) => (
                    <div key={s.id} className="flex flex-wrap justify-between gap-2 py-2 min-w-0">
                      <span className="min-w-0 break-words">
                        <strong className="font-mono text-[var(--blue)]">{s.kind}</strong> · {s.detail}{' '}
                        {s.user_name ? `(${s.user_name})` : ''}
                      </span>
                      <span className="text-[var(--ink-3)] tabular-nums shrink-0">
                        {s.ip} · {frDateTime(s.ts)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="estm-card min-w-0 p-4 sm:p-5 space-y-3">
              <h3 className="font-display text-sm font-bold">Journal d’audit administratif ({data.audit_log.length})</h3>
              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--line)] text-xs">
                {data.audit_log.length === 0 ? (
                  <p className="py-4 text-[var(--ink-3)]">Aucune action d’audit récente.</p>
                ) : (
                  data.audit_log.map((a) => (
                    <div key={a.id} className="flex flex-wrap justify-between gap-2 py-2 min-w-0">
                      <span className="min-w-0 break-words">
                        <strong>{a.actor_name}</strong> · <code className="font-mono">{a.action}</code> · {a.detail}
                      </span>
                      <span className="text-[var(--ink-3)] tabular-nums shrink-0">
                        {a.promo} · {frDateTime(a.created_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AnneePage({
  bootstrap,
  onRefreshBootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [nextYear, setNextYear] = useState('2026-2027');
  const [plan, setPlan] = useState<Record<string, { to: string; rep: number[] }>>({});
  const [users, setUsers] = useState<User[]>([]);
  const [archives, setArchives] = useState<AdminOverview['year_archives']>([]);
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');
  const [anneeBusy, setAnneeBusy] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setUsers(res.users);
      setArchives(res.year_archives);

      const nextPlan: Record<string, { to: string; rep: number[] }> = {};
      const order = ['L1', 'L2', 'L3', 'M1', 'M2'];
      for (const p of bootstrap.promotions) {
        const idx = order.indexOf(p.level);
        let to = '@stay';
        if (p.level === 'M2' || p.level === 'L3') {
          const up = idx >= 0 && idx < order.length - 1
            ? bootstrap.promotions.find((x) => x.level === order[idx + 1] && x.filiere === p.filiere)
            : null;
          to = up ? up.code : '@grad';
        } else if (idx >= 0 && idx < order.length - 1) {
          const up = bootstrap.promotions.find((x) => x.level === order[idx + 1] && x.filiere === p.filiere);
          to = up ? up.code : '@stay';
        }
        nextPlan[p.code] = { to, rep: [] };
      }
      setPlan(nextPlan);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    }
  };

  useEffect(() => {
    load();
  }, [bootstrap.promotions.length]);

  const execute = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnneeBusy(true);
    try {
      await apiFetch('/api/admin/annee', {
        method: 'POST',
        body: { next_year: nextYear, plan, word, password },
      });
      setWord('');
      setPassword('');
      onToast(`Passage à l'année ${nextYear} effectué.`);
      await Promise.all([load(), onRefreshBootstrap()]);
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setAnneeBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
          <GraduationCap className="h-6 w-6 text-[var(--blue)]" /> Clôture d’année académique
        </h1>
        <p className="text-sm text-[var(--ink-2)]">
          Année en cours : <strong>{bootstrap.academic_year}</strong>. Planifie le passage des promotions en une
          opération réversible.
        </p>
      </div>

      <form onSubmit={execute} className="space-y-4">
        <div className="estm-card p-5 space-y-4">
          <div className="max-w-xs">
            <label className="mb-1 block text-xs font-bold">Nouvelle année académique</label>
            <input className="estm-input" required value={nextYear} onChange={(e) => setNextYear(e.target.value)} />
          </div>

          <div className="space-y-2.5">
            {bootstrap.promotions.map((p) => {
              const stu = users.filter((u) => u.level === p.code && u.status === 'active' && u.role !== 'staff');
              const cfg = plan[p.code] || { to: '@stay', rep: [] };
              return (
                <div key={p.code} className="estm-card-soft p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold">
                      {p.name} <span className="text-xs font-normal text-[var(--ink-3)]">({stu.length} étudiant(s))</span>
                    </div>
                    <select
                      className="estm-input w-full sm:!w-auto max-w-full !py-1.5 !text-xs"
                      value={cfg.to}
                      onChange={(e) =>
                        setPlan((prev) => ({ ...prev, [p.code]: { ...cfg, to: e.target.value } }))
                      }
                    >
                      <option value="@stay">Rester en {p.name}</option>
                      <option value="@grad">Diplômés (cursus terminé)</option>
                      {bootstrap.promotions
                        .filter((x) => x.code !== p.code)
                        .map((x) => (
                          <option key={x.code} value={x.code}>
                            Passer en → {x.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  {stu.length > 0 && cfg.to !== '@stay' && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[11px] font-semibold text-[var(--ink-3)] mr-1">Redoublants :</span>
                      {stu.map((s) => {
                        const isRep = cfg.rep.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              setPlan((prev) => ({
                                ...prev,
                                [p.code]: {
                                  ...cfg,
                                  rep: isRep ? cfg.rep.filter((id) => id !== s.id) : [...cfg.rep, s.id],
                                },
                              }))
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                              isRep ? 'bg-[var(--gold)] text-[#0f1738]' : 'bg-[var(--paper)] text-[var(--ink-2)]'
                            }`}
                          >
                            {isRep && <Check className="h-3 w-3" />} {s.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="estm-card p-5 space-y-3 max-w-lg">
          <h2 className="font-display text-base font-bold">Confirmation requise</h2>
          <input
            className="estm-input font-mono"
            required
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="Tape ARCHIVER en majuscules"
          />
          <input
            type="password"
            className="estm-input"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Ton mot de passe administrateur"
          />
          <button type="submit" disabled={anneeBusy} className="estm-btn-primary px-5 py-2.5 text-sm cursor-pointer">
            {anneeBusy ? 'Exécution...' : 'Exécuter le passage d’année'}
          </button>
        </div>
      </form>

      {archives.length > 0 && (
        <div className="estm-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Archives récentes</h2>
          {archives.map((ar, idx) => (
            <div key={ar.id} className="estm-card-soft flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
              <div>
                <strong>
                  {ar.year} → {ar.next_year}
                </strong>{' '}
                · {ar.n_pass} admis, {ar.n_rep} redoublant(s), {ar.n_grad} diplômé(s)
              </div>
              {idx === 0 && (
                <button
                  type="button"
                  disabled={anneeBusy}
                  onClick={async () => {
                    if (!password) {
                      onToast('Saisis ton mot de passe dans le champ ci-dessus pour annuler.', 'err');
                      return;
                    }
                    setAnneeBusy(true);
                    try {
                      await apiFetch('/api/admin/annee/undo', { method: 'POST', body: { password } });
                      onToast('Dernier passage annulé.');
                      await Promise.all([load(), onRefreshBootstrap()]);
                    } catch (ex) {
                      onToast((ex as Error).message, 'err');
                    } finally {
                      setAnneeBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--paper)] px-2.5 py-1 font-bold text-[var(--bad)] cursor-pointer disabled:opacity-55"
                >
                  <RotateCcw className="h-3 w-3" /> Annuler ce passage
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
