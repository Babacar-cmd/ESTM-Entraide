import { useAppController } from './controllers/useAppController';
import { AppLayout, ToastBanner } from './views/AppLayout';
import { OfflineIndicator } from './views/components/OfflineIndicator';
import { AuthPage } from './views/pages/AuthPage';
import { PendingOrWelcomePage } from './views/pages/PendingOrWelcomePage';

export default function App() {
  const ctrl = useAppController();

  if (ctrl.loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="estm-card p-6 max-w-md text-center space-y-3">
          <h1 className="font-display text-xl font-bold">Connexion au campus</h1>
          <p className="text-sm text-[var(--ink-2)]">{ctrl.loadError}</p>
          <button type="button" onClick={() => { void ctrl.loadBootstrap(); }} className="estm-btn-primary px-5 py-2 text-sm cursor-pointer">
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (!ctrl.bootstrap) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <img src="/assets/aistudio/icon-192_f588872b.png" alt="ESTM" className="h-14 w-14 rounded-2xl animate-pulse" />
          <p className="text-xs font-semibold text-[var(--ink-3)]">Chargement d’ESTM Entraide…</p>
        </div>
      </div>
    );
  }

  const bootstrap = ctrl.bootstrap;
  if (!bootstrap.installed || !bootstrap.user) {
    return (
      <>
        <OfflineIndicator />
        <AuthPage
          bootstrap={bootstrap}
          theme={ctrl.theme}
          onToggleTheme={ctrl.toggleTheme}
          onSuccess={ctrl.loadBootstrap}
          onToast={ctrl.showToast}
        />
        {ctrl.toast && <ToastBanner toast={ctrl.toast} />}
      </>
    );
  }

  const user = bootstrap.user;
  if ((user.role === 'staff' && user.staff_ok !== 1) || user.pending_approval === 1 || user.must_change_password === 1) {
    return (
      <>
        <OfflineIndicator />
        <PendingOrWelcomePage
          user={user}
          onLogout={ctrl.handleLogout}
          onDone={ctrl.loadBootstrap}
          onToast={ctrl.showToast}
        />
        {ctrl.toast && <ToastBanner toast={ctrl.toast} />}
      </>
    );
  }

  return (
    <AppLayout
      bootstrap={bootstrap}
      user={user}
      theme={ctrl.theme}
      onSetTheme={ctrl.setTheme}
      onToggleTheme={ctrl.toggleTheme}
      page={ctrl.page}
      selectedPostId={ctrl.selectedPostId}
      onSelectPost={ctrl.setSelectedPostId}
      selectedGroupId={ctrl.selectedGroupId}
      onSelectGroup={ctrl.setSelectedGroupId}
      selectedThreadId={ctrl.selectedThreadId}
      selectedShopItemId={ctrl.selectedShopItemId}
      adminTab={ctrl.adminTab}
      roomScope={ctrl.roomScope}
      guichetPrefill={ctrl.guichetPrefill}
      onClearGuichetPrefill={ctrl.clearGuichetPrefill}
      moreOpen={ctrl.moreOpen}
      onSetMoreOpen={ctrl.setMoreOpen}
      toast={ctrl.toast}
      onToast={ctrl.showToast}
      onRefreshBootstrap={ctrl.loadBootstrap}
      onNavigate={ctrl.navigate}
      onNavigateUrl={ctrl.navigateUrl}
      onGoBack={ctrl.goBack}
      onOpenPost={ctrl.openPost}
      onOpenRoom={ctrl.openRoom}
      onOpenGroup={ctrl.openGroup}
      onHandoffGuichet={ctrl.handoffGuichet}
      onSwitchSpace={ctrl.switchSpace}
      onLogout={ctrl.handleLogout}
    />
  );
}
