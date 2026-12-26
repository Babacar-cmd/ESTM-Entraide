import type { AppBootstrap, PageId } from './types';

export type NavIconKey =
  | 'home'
  | 'guichet'
  | 'journal'
  | 'vote'
  | 'team'
  | 'help'
  | 'rooms'
  | 'groups'
  | 'resources'
  | 'agenda'
  | 'figures'
  | 'boutique'
  | 'members'
  | 'assistant'
  | 'mentoring'
  | 'suggestions'
  | 'sondage'
  | 'promo'
  | 'admin'
  | 'annee'
  | 'profile';

export interface NavDescriptor {
  id: PageId;
  label: string;
  iconKey: NavIconKey;
}

export interface ParsedRoute {
  page: PageId;
  postId: number | null;
  groupId: number | null;
  threadId: number | null;
  shopItemId: number | null;
  adminTab: string | null;
}

function extractShopItemId(hash: string): number | null {
  const m = /^#item-(\d+)$/.exec(hash.trim());
  return m ? Number(m[1]) : null;
}

export function readInitialRoute(): ParsedRoute {
  const sp = new URLSearchParams(window.location.search);
  const page = (sp.get('page') || 'home') as PageId;
  const postId = sp.get('post') ? Number(sp.get('post')) : null;
  const groupId = sp.get('id') ? Number(sp.get('id')) : null;
  const threadId = sp.get('t') ? Number(sp.get('t')) : null;
  const shopItemId = extractShopItemId(window.location.hash || '');
  const adminTab = sp.get('tab');
  return { page, postId, groupId, threadId, shopItemId, adminTab };
}

export function buildRouteUrl(page: PageId): string {
  return page === 'home' ? '/' : `/?page=${page}`;
}

export function parseRouteUrl(rawUrl: string): ParsedRoute | null {
  try {
    const u = new URL(rawUrl, window.location.origin);
    const page = (u.searchParams.get('page') || 'home') as PageId;
    const postId = u.searchParams.get('post') ? Number(u.searchParams.get('post')) : null;
    const groupId = u.searchParams.get('id') ? Number(u.searchParams.get('id')) : null;
    const threadId = u.searchParams.get('t') ? Number(u.searchParams.get('t')) : null;
    const shopItemId = extractShopItemId(u.hash || '');
    const adminTab = u.searchParams.get('tab');
    return { page, postId, groupId, threadId, shopItemId, adminTab };
  } catch {
    return null;
  }
}

export function getPrimaryNavDescriptors(lean: boolean): NavDescriptor[] {
  return lean
    ? [
        { id: 'home', label: 'Tableau de bord', iconKey: 'home' },
        { id: 'guichet', label: 'Guichet ESTM', iconKey: 'guichet' },
        { id: 'journal', label: 'Journal ESTM', iconKey: 'journal' },
        { id: 'vote', label: 'Vote Numérique', iconKey: 'vote' },
        { id: 'team', label: 'Équipe', iconKey: 'team' },
      ]
    : [
        { id: 'home', label: 'Accueil', iconKey: 'home' },
        { id: 'help', label: 'Entraide', iconKey: 'help' },
        { id: 'rooms', label: 'Salons', iconKey: 'rooms' },
        { id: 'groups', label: 'Groupes', iconKey: 'groups' },
        { id: 'resources', label: 'Ressources', iconKey: 'resources' },
      ];
}

export function getSecondaryNavDescriptors(bootstrap: AppBootstrap): NavDescriptor[] {
  const user = bootstrap.user;
  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'staff';
  const lean = bootstrap.lean_view;
  const canManagePromo =
    !lean &&
    Boolean(user) &&
    ((user!.role === 'manager' && user!.level === bootstrap.space) || (isAdmin && bootstrap.space !== 'ADM'));
  const rank = getUserAcademicRank(bootstrap);

  return [
    ...(canManagePromo
      ? [{ id: 'promo' as PageId, label: 'Gérer ma promotion', iconKey: 'promo' as NavIconKey }]
      : []),
    ...(rank === 1
      ? [{ id: 'mentoring' as PageId, label: 'Demander à un aîné', iconKey: 'mentoring' as NavIconKey }]
      : rank >= 2 && rank <= 4
      ? [{ id: 'mentoring' as PageId, label: 'Mentorat', iconKey: 'mentoring' as NavIconKey }]
      : rank === 5
      ? [{ id: 'mentoring' as PageId, label: 'Questions reçues', iconKey: 'mentoring' as NavIconKey }]
      : []),
    ...(lean
      ? [
          { id: 'agenda' as PageId, label: 'Agenda', iconKey: 'agenda' as NavIconKey },
          { id: 'figures' as PageId, label: 'Figures ESTM', iconKey: 'figures' as NavIconKey },
          { id: 'boutique' as PageId, label: 'Entrepreneurs', iconKey: 'boutique' as NavIconKey },
        ]
      : [
          { id: 'boutique' as PageId, label: 'Entrepreneurs', iconKey: 'boutique' as NavIconKey },
          { id: 'guichet' as PageId, label: 'Guichet ESTM', iconKey: 'guichet' as NavIconKey },
          { id: 'journal' as PageId, label: 'Journal ESTM', iconKey: 'journal' as NavIconKey },
          { id: 'figures' as PageId, label: 'Figures ESTM', iconKey: 'figures' as NavIconKey },
          { id: 'vote' as PageId, label: 'Vote Numérique', iconKey: 'vote' as NavIconKey },
          { id: 'agenda' as PageId, label: 'Agenda', iconKey: 'agenda' as NavIconKey },
          { id: 'members' as PageId, label: 'Membres', iconKey: 'members' as NavIconKey },
        ]),
    ...(bootstrap.ai_enabled ? [{ id: 'assistant' as PageId, label: 'Assistant ESTM', iconKey: 'assistant' as NavIconKey }] : []),
    { id: 'suggestions', label: 'Suggestions', iconKey: 'suggestions' },
    ...(isStaff || isAdmin ? [] : [{ id: 'sondage' as PageId, label: 'Questionnaire', iconKey: 'sondage' as NavIconKey }]),
    ...(isAdmin
      ? [
          { id: 'sondage' as PageId, label: 'Résultats Sondage', iconKey: 'sondage' as NavIconKey },
          { id: 'admin' as PageId, label: 'Administration', iconKey: 'admin' as NavIconKey },
          { id: 'annee' as PageId, label: 'Année académique', iconKey: 'annee' as NavIconKey },
        ]
      : []),
  ];
}

export function getUserAcademicRank(bootstrap: AppBootstrap): number {
  const user = bootstrap.user;
  if (!user || (user.role !== 'student' && user.role !== 'manager')) return 0;
  const promo = bootstrap.promotions.find((p) => p.code === user.level);
  const level = String(promo?.level || user.level || '').trim().toUpperCase();
  const code = String(promo?.code || user.level || '').trim().toUpperCase();
  if (/^L1(?:[^A-Z0-9]|$)/.test(level) || /^L1(?:-|$)/.test(code)) return 1;
  if (/^L2(?:[^A-Z0-9]|$)/.test(level) || /^L2(?:-|$)/.test(code)) return 2;
  if (/^L3(?:[^A-Z0-9]|$)/.test(level) || /^L3(?:-|$)/.test(code)) return 3;
  if (/^M1(?:[^A-Z0-9]|$)/.test(level) || /^M1(?:-|$)/.test(code)) return 4;
  if (/^M2(?:[^A-Z0-9]|$)/.test(level) || /^M2(?:-|$)/.test(code)) return 5;
  if (level === 'LICENCE') return 1;
  if (level === 'MASTER') return 4;
  return 0;
}

export function getUserAcademicCycle(bootstrap: AppBootstrap): 'licence' | 'master' | null {
  const rank = getUserAcademicRank(bootstrap);
  if (rank >= 1 && rank <= 3) return 'licence';
  if (rank >= 4 && rank <= 5) return 'master';
  return null;
}

export function getActiveSpaceLabel(bootstrap: AppBootstrap): string {
  if (bootstrap.lean_view) return 'Bureau ESTM';
  const activePromo = bootstrap.promotions.find((p) => p.code === bootstrap.space);
  return activePromo?.name || bootstrap.space;
}
