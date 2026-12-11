import { Download, PlayCircle, Volume2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface TutorialChapter {
  start: number;
  label: string;
}

const TUTORIAL_CHAPTERS: TutorialChapter[] = [
  { start: 0, label: 'Introduction : Inscription et connexion' },
  { start: 5.15, label: 'Inscription (1/4) : Ouvrir le formulaire' },
  { start: 8.7, label: 'Inscription (1/4) : Choisir son profil' },
  { start: 12.25, label: 'Inscription (2/4) : Identité, e-mail et Kairos' },
  { start: 16.3, label: 'Inscription (3/4) : Promotion, classe et mot de passe' },
  { start: 20.85, label: 'Inscription (4/4) : Vérification dans la promotion' },
  { start: 24.9, label: 'Inscription (4/4) : Validation éventuelle du compte' },
  { start: 28.45, label: 'Connexion (1/2) : E-mail, Kairos et mot de passe' },
  { start: 33.0, label: 'Connexion (2/2) : Rester connecté ou mot de passe oublié' },
  { start: 37.55, label: 'Bienvenue sur ESTM Entraide' },
];

function getChapterIndex(time: number): number {
  let idx = 0;
  for (let i = 0; i < TUTORIAL_CHAPTERS.length; i += 1) {
    if (time >= TUTORIAL_CHAPTERS[i].start) {
      idx = i;
    }
  }
  return idx;
}

export function AuthTutorialModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [chapterIndex, setChapterIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setChapterIndex(0);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const currentChapter = TUTORIAL_CHAPTERS[chapterIndex] ?? TUTORIAL_CHAPTERS[0];

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    setChapterIndex(getChapterIndex(video.currentTime));
  };

  const jumpToChapter = (idx: number) => {
    const video = videoRef.current;
    if (!video) return;
    const chapter = TUTORIAL_CHAPTERS[idx];
    if (!chapter) return;
    video.currentTime = chapter.start + 0.05;
    setChapterIndex(idx);
    if (video.paused) {
      void video.play().catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-tutorial-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="estm-card w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--line)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[var(--blue)]">
              <PlayCircle className="h-5 w-5 shrink-0" />
              <h2 id="auth-tutorial-title" className="font-display text-base sm:text-lg font-bold text-[var(--ink)]">
                Guide vidéo : S’inscrire &amp; se connecter
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-3)]">
              Tutoriel pas à pas avec voix off féminine (41 s) — uniquement sur l’inscription et la connexion ESTM Entraide
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la vidéo"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--line-2)] text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--paper-2)] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-[var(--line)] bg-[#090f42]">
          <video
            ref={videoRef}
            controls
            playsInline
            preload="metadata"
            src="/tutoriel-inscription-connexion.mp4"
            onTimeUpdate={handleTimeUpdate}
            onSeeked={handleTimeUpdate}
            className="w-full aspect-video bg-[#090f42]"
          />
        </div>

        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--blue)]">
              Étape en cours
            </span>
            <p className="text-xs sm:text-sm font-semibold text-[var(--ink)] truncate">{currentChapter.label}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpToChapter(1)}
              className="min-h-[36px] rounded-lg border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--blue)] cursor-pointer"
            >
              1. Inscription
            </button>
            <button
              type="button"
              onClick={() => jumpToChapter(7)}
              className="min-h-[36px] rounded-lg border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--blue)] cursor-pointer"
            >
              2. Connexion
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 min-[420px]:flex min-[420px]:flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex min-h-[44px] w-full min-[420px]:w-auto items-center justify-center gap-2 rounded-xl border border-[var(--line-2)] bg-[var(--paper-2)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--ink-2)]">
            <Volume2 className="h-4 w-4 text-[var(--blue)] shrink-0" />
            <span>Voix off féminine (FR) intégrée</span>
          </div>

          <a
            href="/tutoriel-inscription-connexion.mp4"
            download="ESTM-Entraide-Inscription-Connexion.mp4"
            className="estm-btn-primary inline-flex min-h-[44px] w-full min-[420px]:w-auto items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Télécharger la vidéo (.mp4)</span>
          </a>
        </div>
      </div>
    </div>
  );
}
