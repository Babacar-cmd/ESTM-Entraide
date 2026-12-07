import React, { useState } from 'react';
import { Clock, Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { apiFetch, DESK_LABELS } from '../../models/apiClient';
import type { User } from '../../models/types';

export function PendingOrWelcomePage({
  user,
  onLogout,
  onDone,
  onToast,
}: {
  user: User;
  onLogout: () => void;
  onDone: () => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (user.role === 'staff' && user.staff_ok !== 1) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4">
        <div className="estm-card w-full max-w-md p-5 sm:p-6 text-center shadow-lg">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--s7)]">
            <Clock className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--ink)]">Compte en attente</h1>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            Bonjour <strong>{user.name}</strong>. Ton inscription au pôle{' '}
            <strong>{DESK_LABELS[user.staff_role] || 'Responsable'}</strong> est bien enregistrée. Un administrateur
            doit maintenant la valider avant l’accès complet.
          </p>
          <div className="mt-6 grid grid-cols-1 min-[380px]:flex min-[380px]:flex-wrap min-[380px]:justify-center gap-2">
            <button
              type="button"
              onClick={onDone}
              className="estm-btn-primary min-h-[44px] w-full min-[380px]:w-auto px-4 py-2.5 text-sm cursor-pointer"
            >
              Vérifier le statut
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] w-full min-[380px]:w-auto items-center justify-center gap-1.5 rounded-xl border border-[var(--line-2)] px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" /> Déconnexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user.pending_approval === 1) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4">
        <div className="estm-card w-full max-w-md p-5 sm:p-6 text-center shadow-lg">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--s7)]">
            <Clock className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[var(--ink)]">Validation en attente</h1>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            Bonjour <strong>{user.name}</strong>. Ton adresse <span className="font-mono break-all">{user.email}</span> a bien été
            trouvée dans la liste de ta promotion ({user.level}). Un administrateur doit maintenant valider ton compte
            pour débloquer ton espace.
          </p>
          <div className="mt-6 grid grid-cols-1 min-[380px]:flex min-[380px]:flex-wrap min-[380px]:justify-center gap-2">
            <button
              type="button"
              onClick={onDone}
              className="estm-btn-primary min-h-[44px] w-full min-[380px]:w-auto px-4 py-2.5 text-sm cursor-pointer"
            >
              Vérifier le statut
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] w-full min-[380px]:w-auto items-center justify-center gap-1.5 rounded-xl border border-[var(--line-2)] px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" /> Déconnexion
            </button>
          </div>
        </div>
      </div>
    );
  }

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await apiFetch('/api/profile/password', {
        method: 'POST',
        body: { current: curPw, password: newPw },
      });
      onToast('Mot de passe modifié.');
      await onDone();
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center p-4">
      <div className="estm-card w-full max-w-md p-5 sm:p-6 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-[var(--blue)]">
            <KeyRound className="h-5 w-5 shrink-0" />
            <h1 className="font-display text-xl font-bold text-[var(--ink)]">Changement de mot de passe requis</h1>
          </div>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
          Pour ta sécurité, choisis un nouveau mot de passe personnel avant d’accéder à l’application. Si ton mot de
          passe a été réinitialisé par l’administration, saisis le mot de passe temporaire reçu.
        </p>
        {err && <div className="mt-3 rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{err}</div>}
        <form onSubmit={submitPassword} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-bold">Mot de passe actuel / temporaire</label>
            <input
              type={showPw ? 'text' : 'password'}
              required
              className="estm-input"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Nouveau mot de passe (8 car. min, lettre + chiffre)</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                className="estm-input pr-10"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" disabled={busy} className="estm-btn-primary flex-1 py-2.5 text-sm cursor-pointer">
              {busy ? 'Enregistrement...' : 'Valider et continuer'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] px-3.5 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> Quitter
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
