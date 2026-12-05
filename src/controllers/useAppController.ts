import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../models/apiClient';
import { buildRouteUrl, parseRouteUrl, readInitialRoute } from '../models/navigationModel';
import { initNotificationAudioUnlock, playNotificationSound } from '../models/notificationSound';
import type { AppBootstrap, DeskType, PageId } from '../models/types';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface ToastState {
  msg: string;
  type: 'ok' | 'err';
}

export interface GuichetPrefill {
  desk: DeskType;
  subject: string;
  body: string;
}

export interface NavSnapshot {
  page: PageId;
  postId: number | null;
  groupId: number | null;
  threadId: number | null;
  shopItemId: number | null;
  adminTab: string | null;
}

export function useAppController() {
  const [bootstrap, setBootstrap] = useState<AppBootstrap | null>(null);
  const [loadError, setLoadError] = useState('');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('estm_theme');
    return saved === 'dark' || saved === 'light' || saved === 'auto' ? saved : 'auto';
  });

  const initial = readInitialRoute();
  const [page, setPage] = useState<PageId>(initial.page);
  const [selectedPostId, setSelectedPostId] = useState<number | null>(initial.postId);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(initial.groupId);
  const [selectedThreadId, setSelectedThreadId] = useState<number | null>(initial.threadId);
  const [selectedShopItemId, setSelectedShopItemId] = useState<number | null>(initial.shopItemId);
  const [adminTab, setAdminTab] = useState<string | null>(initial.adminTab);
  const [historyStack, setHistoryStack] = useState<NavSnapshot[]>([]);
  const [roomScope, setRoomScope] = useState<string | undefined>(undefined);
  const [guichetPrefill, setGuichetPrefill] = useState<GuichetPrefill | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const lastRefreshRef = useRef(0);
  const hasBootstrappedRef = useRef(false);
  const prevNotifRef = useRef<{ userId: number; unread: number; latestTs: number } | null>(null);

  const showToast = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
  }, []);

  useEffect(() => {
    return initNotificationAudioUnlock();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    localStorage.setItem('estm_theme', theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  const processBootstrapNotifications = useCallback((res: AppBootstrap) => {
    const firstRun = !hasBootstrappedRef.current;
    hasBootstrappedRef.current = true;
    if (!res.installed || !res.user) {
      prevNotifRef.current = null;
      return;
    }
    const nextUnread = res.unread_notifications || 0;
    const nextLatestTs = res.latest_notification_ts || 0;
    const prev = prevNotifRef.current;

    if (!prev || prev.userId !== res.user.id) {
      prevNotifRef.current = { userId: res.user.id, unread: nextUnread, latestTs: nextLatestTs };
      if (!firstRun && nextUnread > 0) {
        playNotificationSound();
      }
      return;
    }

    const hasNewNotif = nextUnread > prev.unread || (nextUnread > 0 && nextLatestTs > prev.latestTs);
    prevNotifRef.current = { userId: res.user.id, unread: nextUnread, latestTs: nextLatestTs };
    if (hasNewNotif) {
      playNotificationSound();
      setToast({ msg: 'Nouvelle notification reçue.', type: 'ok' });
    }
  }, []);

  const loadBootstrap = useCallback(
    async (nextBootstrap?: AppBootstrap) => {
      lastRefreshRef.current = Date.now();
      if (nextBootstrap) {
        processBootstrapNotifications(nextBootstrap);
        setBootstrap(nextBootstrap);
        setLoadError('');
        return;
      }
      try {
        const res = await apiFetch<AppBootstrap>('/api/bootstrap');
        processBootstrapNotifications(res);
        setBootstrap(res);
        setLoadError('');
      } catch (ex) {
        setLoadError((ex as Error).message || 'Impossible de contacter le serveur.');
      }
    },
    [processBootstrapNotifications]
  );

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const isSignedIn = Boolean(bootstrap?.installed && bootstrap?.user);

  useEffect(() => {
    if (!isSignedIn) return;
    const refreshIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRefreshRef.current < 30000) return;
      loadBootstrap();
    };
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadBootstrap();
      }
    }, 60000);
    window.addEventListener('focus', refreshIfStale);
    document.addEventListener('visibilitychange', refreshIfStale);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshIfStale);
      document.removeEventListener('visibilitychange', refreshIfStale);
    };
  }, [isSignedIn, loadBootstrap]);

  const pushCurrentSnapshot = useCallback(() => {
    setHistoryStack((prev) => [
      ...prev.slice(-24),
      {
        page,
        postId: selectedPostId,
        groupId: selectedGroupId,
        threadId: selectedThreadId,
        shopItemId: selectedShopItemId,
        adminTab,
      },
    ]);
  }, [page, selectedPostId, selectedGroupId, selectedThreadId, selectedShopItemId, adminTab]);

  const navigate = useCallback(
    (next: PageId) => {
      if (next !== page || selectedPostId !== null || selectedGroupId !== null || selectedThreadId !== null) {
        pushCurrentSnapshot();
      }
      setPage(next);
      setSelectedPostId(null);
      setSelectedGroupId(null);
      setSelectedThreadId(null);
      setSelectedShopItemId(null);
      setAdminTab(null);
      setMoreOpen(false);
      window.history.replaceState(null, '', buildRouteUrl(next));
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [page, selectedPostId, selectedGroupId, selectedThreadId, pushCurrentSnapshot]
  );

  const navigateUrl = useCallback(
    (rawUrl: string) => {
      const parsed = parseRouteUrl(rawUrl);
      if (!parsed) {
        navigate('home');
        return;
      }
      pushCurrentSnapshot();
      setPage(parsed.page);
      setSelectedPostId(parsed.postId);
      setSelectedGroupId(parsed.groupId);
      setSelectedThreadId(parsed.threadId);
      setSelectedShopItemId(parsed.shopItemId);
      setAdminTab(parsed.adminTab);
      setMoreOpen(false);
      window.history.replaceState(null, '', rawUrl.startsWith('/') ? rawUrl : buildRouteUrl(parsed.page));
    },
    [navigate, pushCurrentSnapshot]
  );

  const openPost = useCallback(
    (postId: number) => {
      pushCurrentSnapshot();
      setSelectedPostId(postId);
      setPage('help');
    },
    [pushCurrentSnapshot]
  );

  const openRoom = useCallback(
    (scope: string) => {
      pushCurrentSnapshot();
      setRoomScope(scope);
      setPage('rooms');
    },
    [pushCurrentSnapshot]
  );

  const openGroup = useCallback(
    (groupId: number) => {
      pushCurrentSnapshot();
      setSelectedGroupId(groupId);
      setPage('groups');
    },
    [pushCurrentSnapshot]
  );

  const handoffGuichet = useCallback(
    (prefill: GuichetPrefill) => {
      setGuichetPrefill(prefill);
      navigate('guichet');
    },
    [navigate]
  );

  const clearGuichetPrefill = useCallback(() => {
    setGuichetPrefill(null);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const switchSpace = useCallback(
    async (space: string) => {
      setMoreOpen(false);
      try {
        const res = await apiFetch<{ ok: boolean; space: string; bootstrap?: AppBootstrap }>('/api/space', {
          method: 'POST',
          body: { space },
        });
        setHistoryStack([]);
        setPage('home');
        setSelectedPostId(null);
        setSelectedGroupId(null);
        setSelectedThreadId(null);
        setSelectedShopItemId(null);
        setAdminTab(null);
        await loadBootstrap(res.bootstrap);
      } catch (ex) {
        showToast((ex as Error).message || "Impossible de changer d'espace.", 'err');
      }
    },
    [loadBootstrap, showToast]
  );

  const goBack = useCallback(() => {
    if (historyStack.length > 0) {
      const prev = historyStack[historyStack.length - 1];
      setHistoryStack((s) => s.slice(0, -1));
      setPage(prev.page);
      setSelectedPostId(prev.postId);
      setSelectedGroupId(prev.groupId);
      setSelectedThreadId(prev.threadId);
      setSelectedShopItemId(prev.shopItemId);
      setAdminTab(prev.adminTab);
      setMoreOpen(false);
      window.history.replaceState(null, '', buildRouteUrl(prev.page));
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (page !== 'home') {
      setPage('home');
      setSelectedPostId(null);
      setSelectedGroupId(null);
      setSelectedThreadId(null);
      setSelectedShopItemId(null);
      setAdminTab(null);
      window.history.replaceState(null, '', buildRouteUrl('home'));
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (bootstrap?.user?.role === 'admin' && bootstrap.space !== 'ADM') {
      void switchSpace('ADM');
    }
  }, [historyStack, page, bootstrap, switchSpace]);

  const handleLogout = useCallback(async () => {
    let nextBootstrap: AppBootstrap | undefined;
    try {
      const res = await apiFetch<{ ok?: boolean; bootstrap?: AppBootstrap }>('/api/auth/logout', { method: 'POST' });
      nextBootstrap = res.bootstrap;
    } catch {
      // Clear local session view even if request fails
    }
    prevNotifRef.current = null;
    setHistoryStack([]);
    setPage('home');
    await loadBootstrap(nextBootstrap);
  }, [loadBootstrap]);

  return {
    bootstrap,
    loadError,
    theme,
    setTheme,
    toggleTheme,
    page,
    selectedPostId,
    setSelectedPostId,
    selectedGroupId,
    setSelectedGroupId,
    selectedThreadId,
    selectedShopItemId,
    adminTab,
    canGoBack: historyStack.length > 0 || page !== 'home' || (bootstrap?.user?.role === 'admin' && bootstrap.space !== 'ADM'),
    goBack,
    roomScope,
    guichetPrefill,
    clearGuichetPrefill,
    moreOpen,
    setMoreOpen,
    toast,
    showToast,
    loadBootstrap,
    navigate,
    navigateUrl,
    openPost,
    openRoom,
    openGroup,
    handoffGuichet,
    switchSpace,
    handleLogout,
  };
}
