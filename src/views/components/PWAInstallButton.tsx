import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../controllers/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    try {
      const outcome = await promptInstall();
      if (outcome !== 'prompted') {
        setShowGuide(true);
      }
    } catch {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] transition-colors cursor-pointer min-h-[38px] shrink-0'
            : 'inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] transition-colors cursor-pointer min-h-[44px]'
        }
        title="Installer ESTM Entraide sur cet appareil"
      >
        <Download className="h-4 w-4 text-[var(--blue)] shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Installer l&apos;application</span>
        {compact && <span className="hidden min-[360px]:inline sm:hidden">Installer</span>}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="estm-card w-full max-w-md max-h-[90dvh] overflow-y-auto p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src="/assets/aistudio/icon-192_f588872b.png"
                  alt="ESTM"
                  className="h-10 w-10 rounded-xl shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold truncate">Installer ESTM Entraide</h3>
                  <p className="text-xs text-[var(--ink-3)]">Accès rapide depuis l’écran d’accueil</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--paper-2)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[var(--ink-2)]">
              {isIOS ? (
                <ol className="space-y-2 rounded-xl bg-[var(--paper-2)] p-3.5">
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[var(--blue)]">1.</span>
                    <span>
                      Ouvre cette page dans <strong>Safari</strong> puis touche{' '}
                      <Share className="inline h-4 w-4 text-[var(--blue)]" /> <strong>Partager</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-mono font-bold text-[var(--blue)]">2.</span>
                    <span>
                      Choisis <strong>Sur l’écran d’accueil</strong> puis valide <strong>Ajouter</strong>.
                    </span>
                  </li>
                </ol>
              ) : (
                <div className="space-y-2 rounded-xl bg-[var(--paper-2)] p-3.5">
                  <p className="flex items-start gap-2">
                    <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--blue)]" />
                    <span>
                      Dans Chrome, Edge ou Brave : ouvre le menu du navigateur (<strong>⋮</strong>) ou clique sur
                      l’icône d’installation dans la barre d’adresse, puis sélectionne{' '}
                      <strong>Installer l’application</strong> (ou <strong>Ajouter à l’écran d’accueil</strong>).
                    </span>
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="estm-btn-primary px-4 py-2 text-sm cursor-pointer"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
