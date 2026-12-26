import React, { useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  Bot,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  Home,
  Lightbulb,
  Menu,
  MessageSquare,
  MessagesSquare,
  Moon,
  Newspaper,
  Settings,
  ShoppingBag,
  Smartphone,
  Sun,
  User as UserIcon,
  Users,
  Vote,
  X,
} from 'lucide-react';
import type { GuichetPrefill, ThemeMode, ToastState } from '../controllers/useAppController';
import {
  dismissDeviceNotificationPrompt,
  getDeviceNotificationPermission,
  isDeviceNotificationPromptDismissed,
  isDeviceNotificationSupported,
  requestDeviceNotificationPermission,
  showDeviceNotification,
  syncPushSubscription,
} from '../models/deviceNotifications';
import { playNotificationSound, setNotificationSoundEnabled } from '../models/notificationSound';
import {
  getActiveSpaceLabel,
  getPrimaryNavDescriptors,
  getSecondaryNavDescriptors,
  type NavIconKey,
} from '../models/navigationModel';
import type { AppBootstrap, PageId, User } from '../models/types';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { Avatar } from './components/UiPrimitives';
import { AdminPage, AnneePage } from './pages/AdminAndAnneePages';
import { AgendaPage, AssistantPage, SondagePage, TeamPage } from './pages/AgendaTeamAssistantSondagePages';
import { BoutiquePage, FiguresPage, JournalPage } from './pages/BoutiqueAndJournalAndFiguresPages';
import { GroupsPage } from './pages/GroupsPage';
import { GuichetPage, SuggestionsPage } from './pages/GuichetAndSuggestionsPages';
import { HelpPage } from './pages/HelpAndPostPage';
import { HomePage } from './pages/HomePage';
import { ManagePromoPage } from './pages/ManagePromoPage';
import { MentoringPage } from './pages/MentoringPage';
import { MembersPage, NotificationsPage, ProfilePage } from './pages/MembersNotifsProfilePages';
import { ResourcesPage, RoomsPage } from './pages/RoomsAndResourcesPage';
import { VotePage } from './pages/VotePage';

function NavIcon({ iconKey }: { iconKey: NavIconKey }) {
  switch (iconKey) {
    case 'home':
      return <Home className="h-4 w-4" />;
    case 'guichet':
      return <Building2 className="h-4 w-4" />;
    case 'journal':
      return <Newspaper className="h-4 w-4" />;
    case 'vote':
      return <Vote className="h-4 w-4" />;
    case 'team':
      return <CheckSquare className="h-4 w-4" />;
    case 'help':
      return <HelpCircle className="h-4 w-4" />;
    case 'rooms':
      return <MessageSquare className="h-4 w-4" />;
    case 'groups':
      return <Users className="h-4 w-4" />;
    case 'resources':
      return <FolderOpen className="h-4 w-4" />;
    case 'agenda':
      return <Calendar className="h-4 w-4" />;
    case 'figures':
      return <Award className="h-4 w-4" />;
    case 'boutique':
      return <ShoppingBag className="h-4 w-4" />;
    case 'members':
      return <Users className="h-4 w-4" />;
    case 'assistant':
      return <Bot className="h-4 w-4" />;
    case 'mentoring':
      return <MessagesSquare className="h-4 w-4" />;
    case 'suggestions':
      return <Lightbulb className="h-4 w-4" />;
    case 'sondage':
      return <ClipboardList className="h-4 w-4" />;
    case 'promo':
      return <BookOpen className="h-4 w-4" />;
    case 'admin':
      return <Settings className="h-4 w-4" />;
    case 'annee':
      return <GraduationCap className="h-4 w-4" />;
    case 'profile':
      return <UserIcon className="h-4 w-4" />;
  }
}

export function ToastBanner({
  toast,
  onNavigateUrl,
}: {
  toast: ToastState;
  onNavigateUrl?: (url: string) => void;
}) {
  const clickable = Boolean(toast.url && onNavigateUrl);
  const bg = toast.type === 'err' ? 'bg-[var(--bad)]' : toast.url ? 'bg-[var(--blue)]' : 'bg-[var(--ok)]';
  if (clickable) {
    return (
      <button
        type="button"
        role="status"
        onClick={() => onNavigateUrl!(toast.url!)}
        className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-3 sm:right-4 left-3 sm:left-auto z-50 max-w-sm rounded-xl px-4 py-3 text-left text-xs text-white shadow-xl cursor-pointer hover:opacity-95 transition-opacity ${bg}`}
      >
        <div className="font-bold leading-snug">{toast.msg}</div>
        {toast.body && <div className="mt-0.5 line-clamp-2 font-normal text-white/90">{toast.body}</div>}
        <div className="mt-1 text-[10px] font-bold uppercase tracking-wide text-white/80">Ouvrir la discussion →</div>
      </button>
    );
  }
  return (
    <div
      role="status"
      className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 right-3 sm:right-4 left-3 sm:left-auto z-50 max-w-sm rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xl ${bg}`}
    >
      {toast.msg}
    </div>
  );
}

export function AppLayout({
  bootstrap,
  user,
  theme,
  onSetTheme,
  onToggleTheme,
  page,
  selectedPostId,
  onSelectPost,
  selectedGroupId,
  onSelectGroup,
  selectedThreadId,
  selectedShopItemId,
  adminTab,
  roomScope,
  guichetPrefill,
  onClearGuichetPrefill,
  moreOpen,
  onSetMoreOpen,
  toast,
  onToast,
  onRefreshBootstrap,
  onNavigate,
  onNavigateUrl,
  onGoBack,
  onOpenPost,
  onOpenRoom,
  onOpenGroup,
  onSwitchSpace,
  onLogout,
}: {
  bootstrap: AppBootstrap;
  user: User;
  theme: ThemeMode;
  onSetTheme: (theme: ThemeMode) => void;
  onToggleTheme: () => void;
  page: PageId;
  selectedPostId: number | null;
  onSelectPost: (postId: number | null) => void;
  selectedGroupId: number | null;
  onSelectGroup: (groupId: number | null) => void;
  selectedThreadId: number | null;
  selectedShopItemId: number | null;
  adminTab: string | null;
  roomScope: string | undefined;
  guichetPrefill: GuichetPrefill | null;
  onClearGuichetPrefill: () => void;
  moreOpen: boolean;
  onSetMoreOpen: (open: boolean) => void;
  toast: ToastState | null;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
  onRefreshBootstrap: () => Promise<void>;
  onNavigate: (page: PageId) => void;
  onNavigateUrl: (url: string) => void;
  onGoBack: () => void;
  onOpenPost: (postId: number) => void;
  onOpenRoom: (scope: string) => void;
  onOpenGroup: (groupId: number) => void;
  onSwitchSpace: (space: string) => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const isAdmin = user.role === 'admin';
  const spaceLabel = getActiveSpaceLabel(bootstrap);
  const navPrimary = getPrimaryNavDescriptors(bootstrap.lean_view);
  const navSecondary = getSecondaryNavDescriptors(bootstrap);
  const [devicePerm, setDevicePerm] = useState(() => getDeviceNotificationPermission());
  const [notifPromptDismissed, setNotifPromptDismissed] = useState(() => isDeviceNotificationPromptDismissed());

  const handleEnableDeviceNotif = async () => {
    const perm = await requestDeviceNotificationPermission();
    setDevicePerm(perm);
    if (perm === 'granted') {
      setNotificationSoundEnabled(true);
      playNotificationSound(true);
      await syncPushSubscription(bootstrap.push_vapid_public_key, user.id, true);
      await showDeviceNotification({
        title: 'ESTM Entraide',
        body: 'Les notifications s’afficheront sur ton écran avec le son, même application fermée.',
        force: true,
        onNavigateUrl,
      });
      onToast('Notifications écran et arrière-plan activées.');
    } else {
      onToast('Autorise les notifications dans ton navigateur pour les recevoir sur l’écran.', 'err');
    }
  };

  const renderPage = () => {
    switch (page) {
      case 'home':
        return (
          <HomePage
            bootstrap={bootstrap}
            onNavigate={onNavigate}
            onOpenPost={onOpenPost}
            onOpenRoom={onOpenRoom}
            onOpenGroup={onOpenGroup}
          />
        );
      case 'help':
        return (
          <HelpPage
            bootstrap={bootstrap}
            selectedPostId={selectedPostId}
            onSelectPost={onSelectPost}
            onToast={onToast}
          />
        );
      case 'rooms':
        return <RoomsPage bootstrap={bootstrap} initialScope={roomScope} onToast={onToast} />;
      case 'resources':
        return <ResourcesPage bootstrap={bootstrap} onToast={onToast} />;
      case 'groups':
        return (
          <GroupsPage
            bootstrap={bootstrap}
            selectedGroupId={selectedGroupId}
            onSelectGroup={onSelectGroup}
            onToast={onToast}
          />
        );
      case 'boutique':
        return <BoutiquePage bootstrap={bootstrap} selectedItemId={selectedShopItemId} onToast={onToast} />;
      case 'journal':
        return <JournalPage bootstrap={bootstrap} onToast={onToast} />;
      case 'figures':
        return <FiguresPage bootstrap={bootstrap} onToast={onToast} />;
      case 'vote':
        return <VotePage bootstrap={bootstrap} onToast={onToast} />;
      case 'guichet':
        return (
          <GuichetPage
            bootstrap={bootstrap}
            selectedThreadId={selectedThreadId}
            prefill={guichetPrefill}
            onClearPrefill={onClearGuichetPrefill}
            onToast={onToast}
          />
        );
      case 'suggestions':
        return <SuggestionsPage bootstrap={bootstrap} onToast={onToast} />;
      case 'agenda':
        return <AgendaPage bootstrap={bootstrap} onToast={onToast} />;
      case 'team':
        return <TeamPage bootstrap={bootstrap} onToast={onToast} />;
      case 'assistant':
        return (
          <AssistantPage
            bootstrap={bootstrap}
            onNavigateUrl={onNavigateUrl}
            onToast={onToast}
          />
        );
      case 'mentoring':
        return (
          <MentoringPage
            bootstrap={bootstrap}
            selectedThreadId={selectedThreadId}
            onRefreshBootstrap={onRefreshBootstrap}
            onToast={onToast}
          />
        );
      case 'sondage':
        return <SondagePage bootstrap={bootstrap} onToast={onToast} />;
      case 'members':
        return <MembersPage bootstrap={bootstrap} />;
      case 'notifications':
        return (
          <NotificationsPage
            bootstrap={bootstrap}
            onRefreshBootstrap={onRefreshBootstrap}
            onNavigateUrl={onNavigateUrl}
            onToast={onToast}
          />
        );
      case 'profile':
        return (
          <ProfilePage
            bootstrap={bootstrap}
            theme={theme}
            onSetTheme={onSetTheme}
            onRefreshBootstrap={onRefreshBootstrap}
            onLogout={onLogout}
            onToast={onToast}
          />
        );
      case 'promo':
        return (
          <ManagePromoPage
            bootstrap={bootstrap}
            onRefreshBootstrap={onRefreshBootstrap}
            onToast={onToast}
          />
        );
      case 'admin':
        return (
          <AdminPage
            bootstrap={bootstrap}
            initialTab={adminTab}
            onRefreshBootstrap={onRefreshBootstrap}
            onToast={onToast}
          />
        );
      case 'annee':
        return <AnneePage bootstrap={bootstrap} onRefreshBootstrap={onRefreshBootstrap} onToast={onToast} />;
      default:
        return (
          <HomePage
            bootstrap={bootstrap}
            onNavigate={onNavigate}
            onOpenPost={() => onNavigate('help')}
            onOpenRoom={() => onNavigate('rooms')}
            onOpenGroup={() => onNavigate('groups')}
          />
        );
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <OfflineIndicator />

      <div className="flex flex-1 min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:w-60 xl:w-[272px] lg:shrink-0 lg:flex-col border-r border-[var(--line)] bg-[var(--paper)] p-3.5 xl:p-4">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--line)]">
            <button type="button" onClick={() => onNavigate('home')} className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer">
              <img src="/assets/aistudio/icon-192_f588872b.png" alt="ESTM" className="h-9 w-9 rounded-xl shadow-xs shrink-0" />
              <div className="min-w-0">
                <div className="font-display text-base font-extrabold leading-tight truncate">ESTM Entraide</div>
                <div className="text-[11px] font-medium text-[var(--ink-3)] truncate">{spaceLabel}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="rounded-xl p-2 text-[var(--ink-3)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)] transition-colors cursor-pointer shrink-0"
              title="Changer de thème"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          {isAdmin && (
            <div className="mt-3.5">
              <label className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-3)]">Espace supervisé</label>
              <select
                className="estm-input !py-1.5 !text-xs font-medium"
                value={bootstrap.space}
                onChange={(e) => onSwitchSpace(e.target.value)}
              >
                <option value="ADM">Bureau ESTM (Administration)</option>
                {bootstrap.promotions.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <nav className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
            <div className="space-y-1">
              <div className="px-3 pb-1 text-[11px] font-semibold text-[var(--ink-3)]">Principal</div>
              {navPrimary.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-all duration-150 ${
                    page === item.id
                      ? 'bg-[var(--blue)] text-white shadow-sm'
                      : 'text-[var(--ink-2)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <NavIcon iconKey={item.iconKey} />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>

            <div className="space-y-1 border-t border-[var(--line)] pt-3">
              <div className="px-3 pb-1 text-[11px] font-semibold text-[var(--ink-3)]">Campus & services</div>
              {navSecondary.map((item) => {
                const badgeCount = item.id === 'mentoring' ? bootstrap.unread_mentoring || 0 : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-all duration-150 ${
                      page === item.id
                        ? 'bg-[var(--blue)] text-white shadow-sm'
                        : 'text-[var(--ink-2)] hover:bg-[var(--paper-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <NavIcon iconKey={item.iconKey} />
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {badgeCount > 0 && (
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                          page === item.id ? 'bg-white/25 text-white' : 'bg-[var(--bad)] text-white'
                        }`}
                      >
                        {badgeCount > 99 ? '99+' : badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          <div className="mt-4 space-y-2.5 border-t border-[var(--line)] pt-3">
            <PWAInstallButton />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-[var(--paper-2)] transition-colors cursor-pointer"
              >
                <Avatar name={user.name} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{user.name}</div>
                  <div className="text-[11px] text-[var(--ink-3)] truncate">{user.klass ? `Classe ${user.klass}` : user.role}</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--ink-2)] hover:bg-[var(--paper-2)] transition-colors cursor-pointer"
                title="Notifications"
              >
                <Bell className="h-[18px] w-[18px]" />
                {bootstrap.unread_notifications > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--bad)] px-1 font-mono text-[9px] font-bold leading-none text-white ring-2 ring-[var(--paper)] tabular-nums">
                    {bootstrap.unread_notifications > 99 ? '99+' : bootstrap.unread_notifications}
                  </span>
                )}
              </button>
            </div>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex flex-1 flex-col min-w-0">
          {/* Mobile & Tablet Top Header */}
          <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--paper)]/95 px-3 sm:px-5 py-2 backdrop-blur-sm pt-safe">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
            >
              <img src="/assets/aistudio/icon-192_f588872b.png" alt="ESTM" className="h-8 w-8 rounded-lg shrink-0" />
              <div className="min-w-0">
                <div className="font-display text-sm font-extrabold leading-tight truncate">ESTM Entraide</div>
                <div className="text-[10px] text-[var(--ink-3)] truncate">{spaceLabel}</div>
              </div>
            </button>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Changer de thème"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-2)] hover:bg-[var(--paper-2)] cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-2)] hover:bg-[var(--paper-2)] cursor-pointer"
              >
                <Bell className="h-[18px] w-[18px]" />
                {bootstrap.unread_notifications > 0 && (
                  <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--bad)] px-1 font-mono text-[9px] font-bold leading-none text-white ring-2 ring-[var(--paper)] tabular-nums">
                    {bootstrap.unread_notifications > 99 ? '99+' : bootstrap.unread_notifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                aria-label="Mon profil"
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[var(--paper-2)] cursor-pointer"
              >
                <Avatar name={user.name} size="sm" />
              </button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 sm:px-6 pt-3.5 sm:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:px-8 lg:pt-7 lg:pb-10">
            {isDeviceNotificationSupported() && devicePerm === 'default' && !notifPromptDismissed && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line-2)] bg-[var(--paper)] px-3.5 sm:px-4 py-3 shadow-xs">
                <div className="flex min-w-0 flex-1 items-center gap-2.5 text-xs text-[var(--ink-2)]">
                  <Smartphone className="h-4 w-4 text-[var(--blue)] shrink-0" />
                  <span className="min-w-0">Active les notifications sur ton appareil (même application fermée) avec signal sonore.</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEnableDeviceNotif}
                    className="estm-btn-primary px-3.5 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                  >
                    Activer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissDeviceNotificationPrompt();
                      setNotifPromptDismissed(true);
                    }}
                    className="rounded-lg p-1.5 text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer"
                    aria-label="Fermer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
            {((page !== 'home' && !(page === 'help' && selectedPostId !== null) && !(page === 'groups' && selectedGroupId !== null)) ||
              (isAdmin && bootstrap.space !== 'ADM')) && (
              <div className="mb-3 sm:mb-4 flex flex-wrap items-center justify-between gap-2">
                {page !== 'home' &&
                  !(page === 'help' && selectedPostId !== null) &&
                  !(page === 'groups' && selectedGroupId !== null) && (
                    <button
                      type="button"
                      onClick={onGoBack}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 text-xs font-bold text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Retour
                    </button>
                  )}
                {isAdmin && bootstrap.space !== 'ADM' && (
                  <button
                    type="button"
                    onClick={() => onSwitchSpace('ADM')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] bg-[var(--blue-soft)] px-3 py-1.5 text-xs font-bold text-[var(--blue)] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Retour au Bureau ESTM
                  </button>
                )}
              </div>
            )}
            <div key={`${page}-${bootstrap.space}`} className="estm-page-enter">
              {renderPage()}
            </div>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-[var(--line)] bg-[var(--paper)]/95 px-1 pt-1 pb-safe backdrop-blur-sm">
        {navPrimary.slice(0, 4).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className={`flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-bold cursor-pointer ${
              page === item.id ? 'text-[var(--blue)]' : 'text-[var(--ink-3)]'
            }`}
          >
            <NavIcon iconKey={item.iconKey} />
            <span className="truncate max-w-full">{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => onSetMoreOpen(true)}
          className={`relative flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-bold cursor-pointer ${
            moreOpen ? 'text-[var(--blue)]' : 'text-[var(--ink-3)]'
          }`}
        >
          <span className="relative">
            <Menu className="h-4 w-4" />
            {(bootstrap.unread_mentoring || 0) > 0 && (
              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[var(--bad)] ring-2 ring-[var(--paper)]" />
            )}
          </span>
          <span>Plus</span>
        </button>
      </nav>

      {/* Mobile "Plus" Drawer */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs"
          onClick={() => onSetMoreOpen(false)}
        >
          <div
            className="w-full sm:max-w-xl rounded-t-3xl bg-[var(--paper)] p-4 sm:p-5 pb-safe max-h-[85dvh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-bold">Menu ESTM Entraide</span>
              <button
                type="button"
                onClick={() => onSetMoreOpen(false)}
                aria-label="Fermer le menu"
                className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[var(--paper-2)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isAdmin && (
              <select className="estm-input !text-xs" value={bootstrap.space} onChange={(e) => onSwitchSpace(e.target.value)}>
                <option value="ADM">Bureau ESTM (Administration)</option>
                {bootstrap.promotions.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-2">
              {[...navPrimary.slice(4), ...navSecondary, { id: 'profile' as PageId, label: 'Mon Profil', iconKey: 'profile' as NavIconKey }].map(
                (item) => {
                  const badgeCount = item.id === 'mentoring' ? bootstrap.unread_mentoring || 0 : 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className={`flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold text-left cursor-pointer ${
                        page === item.id ? 'bg-[var(--blue)] text-white' : 'bg-[var(--paper-2)] text-[var(--ink)]'
                      }`}
                    >
                      <NavIcon iconKey={item.iconKey} />
                      <span className="truncate flex-1">{item.label}</span>
                      {badgeCount > 0 && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                            page === item.id ? 'bg-white/25 text-white' : 'bg-[var(--bad)] text-white'
                          }`}
                        >
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      )}
                    </button>
                  );
                }
              )}
            </div>

            <PWAInstallButton />
          </div>
        </div>
      )}

      {toast && <ToastBanner toast={toast} onNavigateUrl={onNavigateUrl} />}
    </div>
  );
}
