import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Crown,
  Download,
  Eye,
  FileText,
  HeartHandshake,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
  Vote,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  apiFetch,
  fileToUploadPayload,
  formatBytes,
  frDateTime,
  imageFileToUploadPayload,
  MAX_VERCEL_FILE_BYTES,
} from '../../models/apiClient';
import { ConfirmModal, EmptyState } from '../components/UiPrimitives';
import { generateVoteReportPdf } from '../../models/votePdfReport';
import type { AppBootstrap, VoteCandidate, VoteElection } from '../../models/types';

const ENCOURAGEMENT_MESSAGES = [
  "Bravo pour ta campagne et ton engagement auprès des étudiants de l'ESTM. Ton implication fait vivre la démocratie étudiante.",
  "Merci pour ton énergie, tes idées et ta vision pour le campus. Chaque voix portée renforce notre communauté.",
  "Félicitations pour ton parcours exemplaire durant ce scrutin. L'ESTM a besoin de leaders déterminés comme toi.",
  "Un grand merci pour ta participation et ton sens des responsabilités. Continue à inspirer ta promotion !",
];

function CandidatePortrait({
  photoId,
  name,
  className = '',
  imgClassName = '',
  onZoom,
}: {
  photoId: string | null;
  name: string;
  className?: string;
  imgClassName?: string;
  onZoom?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (!photoId || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#16237a] to-[#0d1447] text-white select-none ${className}`}
      >
        <span className="font-display text-3xl font-extrabold tracking-tight">{initials || 'ESTM'}</span>
        <span className="mt-1 text-xs font-medium text-white/75">{name}</span>
      </div>
    );
  }

  return (
    <div className={`group relative overflow-hidden bg-[#0e1446] ${className}`}>
      <img
        src={`/api/files/${photoId}`}
        alt={`Portrait de ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03] ${imgClassName}`}
      />
      {onZoom && (
        <button
          type="button"
          onClick={onZoom}
          title={`Agrandir la photo de ${name}`}
          aria-label={`Agrandir la photo de ${name}`}
          className="absolute right-2.5 bottom-2.5 z-10 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/65 text-white backdrop-blur-xs opacity-90 hover:bg-black/85 transition-colors cursor-pointer"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function VotePage({
  bootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const [election, setElection] = useState<VoteElection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [newTitle, setNewTitle] = useState("Élection présidentielle de l'ESTM");
  const [confirmVoteChoice, setConfirmVoteChoice] = useState<{ id: number | 'blank'; label: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteCand, setConfirmDeleteCand] = useState<VoteCandidate | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{ name: string; url: string } | null>(null);
  const [photoZoom, setPhotoZoom] = useState<{ name: string; klass: string; url: string } | null>(null);

  // Add candidate form (draft)
  const [cName, setCName] = useState('');
  const [cKlass, setCKlass] = useState('');
  const [cSlogan, setCSlogan] = useState('');
  const [cProgram, setCProgram] = useState('');
  const [cPhoto, setCPhoto] = useState<File | null>(null);
  const [cPhotoPreview, setCPhotoPreview] = useState('');
  const [cPdf, setCPdf] = useState<File | null>(null);
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [uploadingPdfId, setUploadingPdfId] = useState<number | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    setLoadErr('');
    try {
      const res = await apiFetch<{ election: VoteElection | null }>('/api/vote');
      setElection(res.election);
    } catch (ex) {
      const msg = (ex as Error).message || 'Impossible de charger le scrutin.';
      setLoadErr(msg);
      onToast(msg, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!cPhoto) {
      setCPhotoPreview('');
      return;
    }
    const url = URL.createObjectURL(cPhoto);
    setCPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cPhoto]);

  const me = bootstrap.user!;
  const isSupervisor =
    me.role === 'admin' ||
    (me.role === 'staff' &&
      me.staff_ok === 1 &&
      (me.staff_role === 'accueil' || me.staff_role === 'communication'));

  const createElection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/vote/election', { method: 'POST', body: { title: newTitle } });
      onToast('Nouveau scrutin créé en préparation.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const clearPhoto = () => {
    setCPhoto(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const clearPdf = () => {
    setCPdf(null);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  };

  const addCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    if (!cName.trim()) {
      const msg = 'Indique le nom complet du candidat.';
      setFormErr(msg);
      onToast(msg, 'err');
      return;
    }
    if (!cPhoto) {
      const msg = 'La photo du candidat est requise.';
      setFormErr(msg);
      onToast(msg, 'err');
      return;
    }
    if (cPdf && cPdf.size > MAX_VERCEL_FILE_BYTES) {
      const msg = 'Le programme PDF dépasse la limite de 3 Mo.';
      setFormErr(msg);
      onToast(msg, 'err');
      return;
    }
    setBusy(true);
    let candidateCreated = false;
    try {
      const photo = await imageFileToUploadPayload(cPhoto);
      const created = await apiFetch<{ ok: boolean; id: number }>('/api/vote/candidates', {
        method: 'POST',
        body: { name: cName, klass: cKlass, slogan: cSlogan, program: cProgram, photo },
      });
      candidateCreated = true;

      if (cPdf) {
        const program_pdf = await fileToUploadPayload(cPdf);
        await apiFetch(`/api/vote/candidates/${created.id}/pdf`, {
          method: 'POST',
          body: { program_pdf, silent: true },
        });
      }

      setCName('');
      setCKlass('');
      setCSlogan('');
      setCProgram('');
      clearPhoto();
      clearPdf();
      onToast('Candidat ajouté.');
      await load();
    } catch (ex) {
      const msg = (ex as Error).message || 'Impossible d’ajouter le candidat.';
      if (candidateCreated) {
        setCName('');
        setCKlass('');
        setCSlogan('');
        setCProgram('');
        clearPhoto();
        clearPdf();
        const partialMsg = `Candidat ajouté, mais le PDF n’a pas pu être envoyé (${msg}). Tu peux joindre un PDF plus léger depuis sa fiche.`;
        setFormErr(partialMsg);
        onToast(partialMsg, 'err');
        await load();
      } else {
        setFormErr(msg);
        onToast(msg, 'err');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCandidatePdfUpload = async (candId: number, file: File | null) => {
    if (!file) return;
    if (file.size > MAX_VERCEL_FILE_BYTES) {
      onToast('Le programme PDF dépasse la limite de 3 Mo.', 'err');
      return;
    }
    setUploadingPdfId(candId);
    try {
      const program_pdf = await fileToUploadPayload(file);
      await apiFetch(`/api/vote/candidates/${candId}/pdf`, {
        method: 'POST',
        body: { program_pdf },
      });
      onToast('Programme PDF mis à jour.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setUploadingPdfId(null);
    }
  };

  const removeCandidatePdf = async (candId: number) => {
    setUploadingPdfId(candId);
    try {
      await apiFetch(`/api/vote/candidates/${candId}/pdf`, {
        method: 'POST',
        body: { remove: true },
      });
      onToast('Programme PDF retiré.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setUploadingPdfId(null);
    }
  };

  const changeStatus = async (action: 'open' | 'close' | 'proclaim' | 'hide') => {
    if (actionBusy) return;
    setActionBusy(action);
    try {
      await apiFetch('/api/vote/status', { method: 'POST', body: { action } });
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setActionBusy(null);
    }
  };

  const deleteElection = async () => {
    if (actionBusy) return;
    setActionBusy('reset');
    try {
      await apiFetch('/api/vote/election', { method: 'DELETE' });
      setConfirmReset(false);
      onToast('Scrutin réinitialisé.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
      setConfirmReset(false);
    } finally {
      setActionBusy(null);
    }
  };

  const deleteCandidate = async () => {
    if (!confirmDeleteCand || actionBusy) return;
    setActionBusy('delete-cand');
    try {
      await apiFetch(`/api/vote/candidates/${confirmDeleteCand.id}`, { method: 'DELETE' });
      setConfirmDeleteCand(null);
      onToast('Candidat retiré.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
      setConfirmDeleteCand(null);
    } finally {
      setActionBusy(null);
    }
  };

  const castVote = async () => {
    if (!confirmVoteChoice || actionBusy) return;
    setActionBusy('cast');
    try {
      await apiFetch('/api/vote/cast', { method: 'POST', body: { choice: confirmVoteChoice.id } });
      setConfirmVoteChoice(null);
      onToast('Ton vote secret est enregistré.');
      await load();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
      setConfirmVoteChoice(null);
    } finally {
      setActionBusy(null);
    }
  };

  const exportPdf = () => {
    if (!election) return;
    try {
      generateVoteReportPdf(election);
      onToast('Rapport PDF téléchargé.');
    } catch {
      onToast('Impossible de générer le rapport PDF.', 'err');
    }
  };

  if (loading) return <div className="estm-card h-72 animate-pulse" />;

  if (loadErr) {
    return (
      <div className="estm-card p-6 max-w-lg space-y-3">
        <h1 className="font-display text-xl font-bold">Vote Numérique</h1>
        <p className="text-sm text-[var(--bad)]">{loadErr}</p>
        <button type="button" onClick={load} className="estm-btn-primary px-4 py-2 text-xs cursor-pointer">
          Réessayer
        </button>
      </div>
    );
  }

  if (!election) {
    return (
      <div className="space-y-6">
        <div className="estm-vote-hero p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <ShieldCheck className="h-4 w-4" />
            <span>Scrutin officiel ESTM</span>
            <span aria-hidden="true">·</span>
            <span>Urne anonyme et chiffrée</span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-white">Vote Numérique</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-white/80">
            Participe aux élections étudiantes de l’ESTM en toute transparence et confidentialité.
          </p>
        </div>
        {isSupervisor ? (
          <form onSubmit={createElection} className="estm-card p-6 space-y-4 max-w-lg">
            <h2 className="font-display text-lg font-bold">Préparer un nouveau scrutin</h2>
            <input
              className="estm-input"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <button type="submit" disabled={busy} className="estm-btn-primary px-5 py-2.5 text-sm cursor-pointer">
              Créer le scrutin
            </button>
          </form>
        ) : (
          <EmptyState
            icon={<Vote className="h-6 w-6" />}
            title="Aucun scrutin en cours"
            hint="Tu recevras une notification dès l’ouverture du prochain vote étudiant."
          />
        )}
      </div>
    );
  }

  const showResults = election.status !== 'draft' && (isSupervisor || election.proclaimed === 1);
  const isProclaimed = election.status === 'closed' && election.proclaimed === 1;
  const sortedResults = showResults
    ? [...election.candidates].sort((a, b) => (b.votes || 0) - (a.votes || 0) || a.id - b.id)
    : [];
  const displayedCandidates = isProclaimed || showResults ? sortedResults : election.candidates;

  const totalBallots =
    election.candidates.reduce((acc, c) => acc + (c.votes || 0), 0) + (election.blank_count || 0);
  const participationPct =
    election.eligible_count > 0 ? Math.min(100, Math.round((election.voted_count * 100) / election.eligible_count)) : 0;

  const maxVotes = sortedResults.reduce((mx, c) => Math.max(mx, c.votes || 0), 0);
  const winners = isProclaimed && maxVotes > 0 ? sortedResults.filter((c) => (c.votes || 0) === maxVotes) : [];
  const winnerIds = new Set(winners.map((w) => w.id));
  const primaryWinner = winners[0] || null;
  const otherCandidates = isProclaimed
    ? displayedCandidates.filter((c) => !winnerIds.has(c.id))
    : displayedCandidates;

  const statusText =
    election.status === 'draft'
      ? 'En préparation'
      : election.status === 'open'
        ? 'Vote ouvert'
        : election.proclaimed
          ? 'Résultats proclamés'
          : 'Vote clos';

  return (
    <div className="space-y-7">
      {/* Ceremonial Hero Header */}
      <section className="estm-vote-hero p-4 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3 max-w-2xl min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold text-white/85">
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <Vote className="h-4 w-4" />
                <span>{statusText}</span>
              </span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-white/75" />
                <span>Urne secrète et anonyme</span>
              </span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-white/75" />
                <span>{election.candidates.length} candidat(s)</span>
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              {election.title}
            </h1>

            {isSupervisor ? (
              <div className="space-y-2 pt-1 max-w-md">
                <div className="flex items-center justify-between text-xs text-white/85 tabular-nums">
                  <span>Participation électorale</span>
                  <span className="font-mono font-semibold text-amber-300">
                    {election.voted_count} / {election.eligible_count} ({participationPct} %)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f3b21b] to-[#ffe58f] transition-all duration-500"
                    style={{ width: `${participationPct}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-1 max-w-xl rounded-2xl border border-amber-300/35 bg-white/10 px-4 py-3 backdrop-blur-xs">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-300/20 text-amber-300">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="space-y-0.5 text-xs sm:text-sm leading-relaxed text-white/95">
                    <p className="font-bold text-amber-300">
                      {election.status === 'draft'
                        ? 'Le grand rendez-vous démocratique de l’ESTM se prépare !'
                        : election.status === 'open' && !election.has_voted
                          ? 'Ton campus, ton avenir, ta voix !'
                          : election.status === 'open' && election.has_voted
                            ? 'Ta voix est dans l’urne — merci pour ton engagement !'
                            : isProclaimed
                              ? 'Le verdict de l’ESTM est officiel !'
                              : 'Les urnes ont parlé — le suspense est à son comble !'}
                    </p>
                    <p className="text-xs text-white/85">
                      {election.status === 'draft'
                        ? 'Découvre les candidat(e)s, compare leurs programmes et prépare ton choix : l’ouverture des votes arrive très bientôt.'
                        : election.status === 'open' && !election.has_voted
                          ? 'Chaque bulletin façonne la vie étudiante de demain. Parcours les programmes et fais entendre ta voix en toute confidentialité.'
                          : election.status === 'open' && election.has_voted
                            ? 'Ton vote secret a bien été scellé. Reste connecté(e) pour vivre ensemble la proclamation des résultats.'
                            : isProclaimed
                              ? 'Découvre le palmarès complet et saluons ensemble l’élan collectif de toute la communauté ESTM.'
                              : 'Le vote est clôturé et les bulletins sont en sécurité. La proclamation officielle des résultats arrive très vite !'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {isSupervisor && (
            <div className="flex flex-wrap items-center gap-2.5">
              {election.status === 'draft' && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => changeStatus('open')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#f3b21b] px-5 py-2.5 text-xs font-extrabold text-[#0f1738] shadow-md hover:brightness-105 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {actionBusy === 'open' ? 'Ouverture...' : 'Ouvrir le vote'}
                </button>
              )}
              {election.status === 'open' && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => changeStatus('close')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--bad)] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {actionBusy === 'close' ? 'Clôture...' : 'Clôturer le vote'}
                </button>
              )}
              {election.status === 'closed' && (
                <>
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => changeStatus(election.proclaimed ? 'hide' : 'proclaim')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#f3b21b] px-5 py-2.5 text-xs font-extrabold text-[#0f1738] shadow-md hover:brightness-105 whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <Trophy className="h-4 w-4" />
                    <span>
                      {actionBusy === 'proclaim' || actionBusy === 'hide'
                        ? 'Mise à jour...'
                        : election.proclaimed
                          ? 'Masquer résultats'
                          : 'Proclamer les résultats'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={exportPdf}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Export PDF
                  </button>
                </>
              )}
              {election.status !== 'open' && (
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Réinitialiser
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Heroic Winner Spotlight after Proclamation */}
      {isProclaimed && primaryWinner && (
        <section aria-label="Proclamation du vainqueur" className="estm-winner-stage p-4 min-[420px]:p-6 sm:p-10">
          <div className="estm-winner-spotlight" aria-hidden="true" />
          <div className="estm-winner-rays" aria-hidden="true" />
          <div className="estm-winner-sweep" aria-hidden="true" />
          <span className="estm-winner-spark" style={{ top: '12%', left: '7%', animationDelay: '0s' }} aria-hidden="true" />
          <span className="estm-winner-spark" style={{ top: '18%', right: '9%', animationDelay: '0.6s', width: 14, height: 14 }} aria-hidden="true" />
          <span className="estm-winner-spark" style={{ top: '52%', left: '34%', animationDelay: '1.1s', width: 10, height: 10 }} aria-hidden="true" />
          <span className="estm-winner-spark" style={{ bottom: '18%', left: '44%', animationDelay: '1.4s', width: 11, height: 11 }} aria-hidden="true" />
          <span className="estm-winner-spark" style={{ bottom: '20%', right: '14%', animationDelay: '1.9s', width: 13, height: 13 }} aria-hidden="true" />
          <span className="estm-winner-ember" style={{ bottom: '14%', left: '12%', animationDelay: '0.2s' }} aria-hidden="true" />
          <span className="estm-winner-ember" style={{ bottom: '10%', left: '26%', animationDelay: '1.4s' }} aria-hidden="true" />
          <span className="estm-winner-ember" style={{ bottom: '12%', left: '37%', animationDelay: '2.5s' }} aria-hidden="true" />
          <span className="estm-winner-ember" style={{ bottom: '16%', right: '22%', animationDelay: '0.9s' }} aria-hidden="true" />

          <div className="relative z-10 flex flex-col items-center gap-6 sm:gap-8 lg:flex-row lg:items-center lg:gap-12">
            {/* Heroic Winner Photo Crest(s) */}
            <div className="flex flex-wrap items-center justify-center gap-6 sm:gap-8 shrink-0">
              {winners.map((w) => (
                <div key={w.id} className="estm-winner-hero-float">
                  <div className="estm-winner-crown mb-2 sm:mb-3 inline-flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#fff0b3] via-[#f3b21b] to-[#c77d00] text-[#0f1738] border border-white/60">
                    <Crown className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>

                  <div className="estm-winner-crest">
                    <div className="estm-winner-pulse-wave" aria-hidden="true" />
                    <div className="estm-winner-pulse-wave estm-winner-pulse-wave-2" aria-hidden="true" />
                    <div className="estm-winner-halo-outer" aria-hidden="true" />
                    <div className="estm-winner-orbit-outer" aria-hidden="true">
                      <span className="estm-winner-orb-dot estm-winner-orb-dot-a" />
                      <span className="estm-winner-orb-dot estm-winner-orb-dot-b" />
                    </div>
                    <div className="estm-winner-ring-dashed" aria-hidden="true" />
                    <div className="estm-winner-ring" aria-hidden="true" />

                    {/* Golden Laurel Wreath flanking the portrait */}
                    <svg
                      viewBox="0 0 64 110"
                      className="estm-winner-laurel estm-winner-laurel-left h-24 w-14 sm:h-28 sm:w-16"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`estm-laurel-${w.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#fff3bd" />
                          <stop offset="55%" stopColor="#f3b21b" />
                          <stop offset="100%" stopColor="#b87300" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M48 98 C24 84, 15 56, 22 18"
                        fill="none"
                        stroke={`url(#estm-laurel-${w.id})`}
                        strokeWidth="2.6"
                        strokeLinecap="round"
                      />
                      <path d="M22 20 C12 24, 10 14, 21 10 C27 14, 26 19, 22 20 Z" fill={`url(#estm-laurel-${w.id})`} />
                      <path d="M19 36 C8 38, 7 28, 18 25 C25 30, 23 35, 19 36 Z" fill={`url(#estm-laurel-${w.id})`} />
                      <path d="M19 53 C7 54, 7 44, 19 42 C25 47, 23 52, 19 53 Z" fill={`url(#estm-laurel-${w.id})`} />
                      <path d="M23 70 C11 70, 12 60, 23 59 C29 64, 27 69, 23 70 Z" fill={`url(#estm-laurel-${w.id})`} />
                      <path d="M32 85 C20 86, 20 76, 31 74 C37 79, 36 84, 32 85 Z" fill={`url(#estm-laurel-${w.id})`} />
                      <path d="M44 96 C34 99, 32 90, 42 87 C47 90, 47 95, 44 96 Z" fill={`url(#estm-laurel-${w.id})`} />
                    </svg>
                    <svg
                      viewBox="0 0 64 110"
                      className="estm-winner-laurel estm-winner-laurel-right h-24 w-14 sm:h-28 sm:w-16"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id={`estm-laurel-r-${w.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#fff3bd" />
                          <stop offset="55%" stopColor="#f3b21b" />
                          <stop offset="100%" stopColor="#b87300" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M48 98 C24 84, 15 56, 22 18"
                        fill="none"
                        stroke={`url(#estm-laurel-r-${w.id})`}
                        strokeWidth="2.6"
                        strokeLinecap="round"
                      />
                      <path d="M22 20 C12 24, 10 14, 21 10 C27 14, 26 19, 22 20 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                      <path d="M19 36 C8 38, 7 28, 18 25 C25 30, 23 35, 19 36 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                      <path d="M19 53 C7 54, 7 44, 19 42 C25 47, 23 52, 19 53 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                      <path d="M23 70 C11 70, 12 60, 23 59 C29 64, 27 69, 23 70 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                      <path d="M32 85 C20 86, 20 76, 31 74 C37 79, 36 84, 32 85 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                      <path d="M44 96 C34 99, 32 90, 42 87 C47 90, 47 95, 44 96 Z" fill={`url(#estm-laurel-r-${w.id})`} />
                    </svg>

                    <div className="estm-winner-frame-inner">
                      <CandidatePortrait
                        photoId={w.photo_id}
                        name={w.name}
                        className={
                          winners.length > 1
                            ? 'h-36 w-36 min-[420px]:h-44 min-[420px]:w-44 sm:h-52 sm:w-52 rounded-full'
                            : 'h-40 w-40 min-[420px]:h-52 min-[420px]:w-52 sm:h-60 sm:w-60 rounded-full'
                        }
                      />
                    </div>
                    <div className="estm-winner-photo-glint" aria-hidden="true" />
                    {w.photo_id && (
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoZoom({
                            name: w.name,
                            klass: w.klass,
                            url: `/api/files/${w.photo_id}`,
                          })
                        }
                        title={`Agrandir la photo de ${w.name}`}
                        aria-label={`Agrandir la photo de ${w.name}`}
                        className="absolute top-3 right-1 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-amber-200/60 bg-[#0b1146]/90 text-amber-200 shadow-lg hover:bg-[#16217a] transition-colors cursor-pointer"
                      >
                        <ZoomIn className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="estm-winner-ribbon">
                    <Trophy className="h-3.5 w-3.5 shrink-0" />
                    <span>{winners.length > 1 ? 'Ex aequo · N°1' : 'Vainqueur · Élu(e)'}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Winner Proclamation Details */}
            <div className="flex-1 min-w-0 text-center lg:text-left space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide text-amber-300">
                <Trophy className="h-4 w-4 shrink-0" />
                <span>
                  {winners.length > 1 ? 'Égalité en tête du scrutin' : 'Élu(e) à la présidence de l’ESTM'}
                </span>
              </div>

              <div>
                <h2 className="font-display text-2xl min-[420px]:text-3xl sm:text-5xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                  {winners.map((w) => w.name).join(' & ')}
                </h2>
                {primaryWinner.klass && (
                  <p className="mt-1.5 text-sm font-semibold text-amber-200">{primaryWinner.klass}</p>
                )}
              </div>

              {primaryWinner.slogan && (
                <blockquote className="max-w-2xl text-sm sm:text-lg italic leading-relaxed text-white/90">
                  « {primaryWinner.slogan} »
                </blockquote>
              )}

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 sm:gap-6 pt-2 border-t border-white/15">
                <div>
                  <div className="text-xs text-white/70">Suffrages obtenus</div>
                  <div className="font-mono text-2xl sm:text-3xl font-bold text-amber-300 tabular-nums">
                    {primaryWinner.votes ?? 0} voix
                  </div>
                </div>
                <div className="h-9 w-px bg-white/15" aria-hidden="true" />
                <div>
                  <div className="text-xs text-white/70">Score final</div>
                  <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {totalBallots > 0 ? Math.round(((primaryWinner.votes || 0) * 100) / totalBallots) : 0} %
                  </div>
                </div>
                {primaryWinner.pdf_file && (
                  <>
                    <div className="h-9 w-px bg-white/15 hidden sm:block" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() =>
                        setPdfPreview({
                          name: primaryWinner.pdf_file!.name,
                          url: `/api/files/${primaryWinner.pdf_file!.id}`,
                        })
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white hover:bg-white/25 transition-colors cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-amber-300" /> Voir le programme officiel
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Closed awaiting proclamation notice for students */}
      {!isSupervisor && election.status === 'closed' && election.proclaimed === 0 && (
        <div className="estm-card p-5 flex items-center gap-3 text-sm font-semibold text-[var(--ink)]">
          <Lock className="h-5 w-5 text-[var(--blue)] shrink-0" />
          <span>Le scrutin est clos. Les résultats seront affichés dès leur proclamation officielle par l’administration.</span>
        </div>
      )}

      {/* Voted confirmation */}
      {!isSupervisor && election.has_voted && (
        <div className="estm-card p-4 flex items-center gap-3 text-sm font-semibold text-[var(--ok)]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>Ton bulletin a bien été enregistré dans l’urne secrète. Merci pour ta participation.</span>
        </div>
      )}

      {/* Candidates Gallery / Results Breakdown */}
      {!(isProclaimed && winners.length > 0 && otherCandidates.length === 0) && (
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[var(--ink)]">
              {isProclaimed && winners.length > 0
                ? 'Autres candidat(e)s — Merci pour leur engagement'
                : showResults
                  ? 'Classement et détail des suffrages'
                  : 'Candidat(e)s en lice'}
            </h2>
            <p className="text-xs text-[var(--ink-2)]">
              {isProclaimed && winners.length > 0
                ? 'Chaque candidature a contribué à faire vivre le débat et la vie étudiante de l’ESTM.'
                : 'Clique sur la loupe d’un portrait pour l’afficher en grand format et consulte les programmes.'}
            </p>
          </div>
          {showResults && (
            <div className="text-xs text-[var(--ink-2)] tabular-nums">
              Total exprimés + blancs : <strong className="font-mono text-[var(--ink)]">{totalBallots}</strong>
              {election.blank_count !== null && (
                <>
                  {' '}
                  · Votes blancs : <strong className="font-mono text-[var(--ink)]">{election.blank_count}</strong>
                </>
              )}
            </div>
          )}
        </div>

        {(isProclaimed && winners.length > 0 ? otherCandidates : displayedCandidates).length === 0 ? (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title="Aucun candidat inscrit pour l'instant"
            hint={isSupervisor ? 'Ajoute au moins deux candidats ci-dessous avant d’ouvrir le scrutin.' : undefined}
          />
        ) : (
          <div className="grid gap-5 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
            {(isProclaimed && winners.length > 0 ? otherCandidates : displayedCandidates).map((c, idx) => {
              const pct = totalBallots > 0 && c.votes !== undefined ? Math.round((c.votes * 100) / totalBallots) : 0;
              const isWinnerCard = winnerIds.has(c.id);
              const encouragement = ENCOURAGEMENT_MESSAGES[idx % ENCOURAGEMENT_MESSAGES.length];

              return (
                <article
                  key={c.id}
                  className="estm-card overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div>
                    {/* Portrait Frame: Heroic for winner (if shown in grid), clean simple frame after proclamation for others, full crisp gallery otherwise */}
                    {isProclaimed ? (
                      <div className="px-5 pt-5">
                        {isWinnerCard ? (
                          <div className="estm-winner-crest-card">
                            <CandidatePortrait
                              photoId={c.photo_id}
                              name={c.name}
                              className="h-64 w-full rounded-[18px]"
                              onZoom={
                                c.photo_id
                                  ? () =>
                                      setPhotoZoom({
                                        name: c.name,
                                        klass: c.klass,
                                        url: `/api/files/${c.photo_id}`,
                                      })
                                  : undefined
                              }
                            />
                          </div>
                        ) : (
                          <div className="overflow-hidden rounded-2xl border-2 border-[var(--line-2)] bg-[var(--paper-2)]">
                            <CandidatePortrait
                              photoId={c.photo_id}
                              name={c.name}
                              className="h-64 w-full"
                              onZoom={
                                c.photo_id
                                  ? () =>
                                      setPhotoZoom({
                                        name: c.name,
                                        klass: c.klass,
                                        url: `/api/files/${c.photo_id}`,
                                      })
                                  : undefined
                              }
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 pb-0">
                        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--paper-2)]">
                          <CandidatePortrait
                            photoId={c.photo_id}
                            name={c.name}
                            className="h-64 sm:h-72 w-full"
                            onZoom={
                              c.photo_id
                                ? () =>
                                    setPhotoZoom({
                                      name: c.name,
                                      klass: c.klass,
                                      url: `/api/files/${c.photo_id}`,
                                    })
                                : undefined
                            }
                          />
                        </div>
                      </div>
                    )}

                    {/* Candidate Typography & Program */}
                    <div className="p-5 space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-xl font-extrabold text-[var(--ink)] leading-snug">
                            {c.name}
                          </h3>
                          {showResults && (
                            <span className="font-mono text-xs font-bold text-[var(--ink-3)] tabular-nums shrink-0">
                              #{sortedResults.findIndex((x) => x.id === c.id) + 1}
                            </span>
                          )}
                        </div>
                        {c.klass && <p className="mt-0.5 text-xs font-semibold text-[var(--blue)]">{c.klass}</p>}
                        {c.slogan && (
                          <p className="mt-1.5 text-xs italic leading-relaxed text-[var(--ink-2)]">« {c.slogan} »</p>
                        )}
                      </div>

                      {c.program && (
                        <p className="text-xs leading-relaxed text-[var(--ink-2)] whitespace-pre-wrap">{c.program}</p>
                      )}

                      {/* Encouragement message for non-winner candidates after proclamation */}
                      {isProclaimed && !isWinnerCard && (
                        <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)]/65 p-3.5 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                            <HeartHandshake className="h-4 w-4 text-[var(--blue)] shrink-0" />
                            <span>Message d’encouragement</span>
                          </div>
                          <p className="text-xs leading-relaxed text-[var(--ink-2)]">{encouragement}</p>
                        </div>
                      )}

                      {/* PDF actions */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {c.pdf_file && (
                          <button
                            type="button"
                            onClick={() =>
                              setPdfPreview({ name: c.pdf_file!.name, url: `/api/files/${c.pdf_file!.id}` })
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--paper-2)] px-3.5 py-2 text-xs font-semibold text-[var(--blue)] hover:brightness-95 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" /> Programme PDF
                          </button>
                        )}

                        {isSupervisor && election.status !== 'closed' && (
                          <label className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--line-2)] bg-[var(--paper-2)]/60 px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer">
                            <Upload className="h-3.5 w-3.5" />
                            <span>{uploadingPdfId === c.id ? 'Envoi...' : c.pdf_file ? 'Remplacer PDF' : 'Ajouter PDF'}</span>
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              className="sr-only"
                              disabled={uploadingPdfId === c.id}
                              onChange={(e) => {
                                const f = e.target.files?.[0] || null;
                                e.target.value = '';
                                handleCandidatePdfUpload(c.id, f);
                              }}
                            />
                          </label>
                        )}

                        {isSupervisor && election.status === 'draft' && c.pdf_file && (
                          <button
                            type="button"
                            disabled={uploadingPdfId === c.id}
                            onClick={() => removeCandidatePdf(c.id)}
                            className="text-xs font-semibold text-[var(--bad)] hover:underline cursor-pointer px-1 py-1"
                          >
                            Retirer PDF
                          </button>
                        )}
                      </div>

                      {showResults && c.votes !== undefined && (
                        <div className="space-y-1.5 pt-2 border-t border-[var(--line)]">
                          <div className="flex justify-between text-xs font-bold tabular-nums">
                            <span className="text-[var(--ink)]">{c.votes} voix</span>
                            <span className="font-mono text-[var(--blue)]">{pct} %</span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--paper-2)]">
                            <div
                              className="h-full rounded-full bg-[var(--blue)] transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {((!isSupervisor && election.status === 'open' && !election.has_voted) ||
                    (isSupervisor && election.status === 'draft')) && (
                    <div className="px-5 pb-5 pt-3 border-t border-[var(--line)] flex items-center justify-between gap-2">
                      {!isSupervisor && election.status === 'open' && !election.has_voted && (
                        <button
                          type="button"
                          onClick={() => setConfirmVoteChoice({ id: c.id, label: c.name })}
                          className="estm-btn-primary w-full min-h-[44px] py-2.5 px-4 text-sm cursor-pointer"
                        >
                          Voter pour {c.name.split(' ')[0]}
                        </button>
                      )}
                      {isSupervisor && election.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCand(c)}
                          className="min-h-[40px] text-xs font-semibold text-[var(--bad)] hover:underline cursor-pointer"
                        >
                          Retirer ce candidat
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* Blank vote option */}
      {!isSupervisor && election.status === 'open' && !election.has_voted && (
        <div className="estm-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-[var(--ink)]">Vote blanc</div>
            <div className="text-xs text-[var(--ink-2)]">Tu peux aussi déposer un bulletin blanc dans l’urne secrète.</div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmVoteChoice({ id: 'blank', label: 'Vote blanc' })}
            className="min-h-[44px] rounded-xl border border-[var(--line-2)] px-5 py-2.5 text-xs font-bold hover:bg-[var(--paper-2)] whitespace-nowrap cursor-pointer"
          >
            Voter blanc
          </button>
        </div>
      )}

      {/* Supervisor: Add candidate */}
      {isSupervisor && election.status === 'draft' && (
        <form onSubmit={addCandidate} noValidate className="estm-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Plus className="h-4 w-4 text-[var(--blue)]" /> Ajouter un candidat
            </h2>
            {election.candidates.length < 2 && (
              <span className="text-xs font-semibold text-[var(--s7)]">
                Minimum 2 candidats requis pour ouvrir le vote ({election.candidates.length}/2)
              </span>
            )}
          </div>

          {formErr && (
            <div className="rounded-xl bg-[var(--bad-soft)] p-3 text-xs font-semibold text-[var(--bad)]">{formErr}</div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              className="estm-input"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Nom complet"
            />
            <input
              className="estm-input"
              value={cKlass}
              onChange={(e) => setCKlass(e.target.value)}
              placeholder="Classe (ex. L3 GLAR A)"
            />
            <input
              className="estm-input"
              value={cSlogan}
              onChange={(e) => setCSlogan(e.target.value)}
              placeholder="Slogan"
            />
          </div>

          <textarea
            className="estm-input min-h-[80px]"
            value={cProgram}
            onChange={(e) => setCProgram(e.target.value)}
            placeholder="Résumé du programme..."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Photo picker */}
            <div className="estm-card-soft p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[var(--ink)]">Photo du candidat (requise)</div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--blue)] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[var(--blue-2)] transition-colors cursor-pointer">
                  <Camera className="h-4 w-4 shrink-0" />
                  <span>{cPhoto ? 'Changer la photo' : 'Choisir une photo'}</span>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      setFormErr('');
                      setCPhoto(e.target.files?.[0] || null);
                    }}
                  />
                </label>

                {cPhoto ? (
                  <div className="flex items-center gap-2 min-w-[180px] flex-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5">
                    {cPhotoPreview && (
                      <img
                        src={cPhotoPreview}
                        alt="Aperçu candidat"
                        className="h-9 w-9 rounded-lg object-cover object-top shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold truncate text-[var(--ink)]">{cPhoto.name}</div>
                      <div className="text-[10px] text-[var(--ink-3)]">{formatBytes(cPhoto.size)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="rounded-lg p-1.5 text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer"
                      title="Retirer la photo"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--ink-3)]">Aucun fichier sélectionné (JPG, PNG, WebP)</span>
                )}
              </div>
            </div>

            {/* PDF picker */}
            <div className="estm-card-soft p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[var(--ink)]">Programme détaillé PDF (optionnel)</div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-4 py-2.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] transition-colors cursor-pointer">
                  <FileText className="h-4 w-4 text-[var(--blue)] shrink-0" />
                  <span>{cPdf ? 'Changer le PDF' : 'Choisir un fichier PDF'}</span>
                  <input
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      setFormErr('');
                      setCPdf(e.target.files?.[0] || null);
                    }}
                  />
                </label>

                {cPdf ? (
                  <div className="flex items-center gap-2 min-w-[180px] flex-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5">
                    <FileText className="h-5 w-5 text-[var(--blue)] shrink-0" />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold truncate text-[var(--ink)]">{cPdf.name}</div>
                      <div className="text-[10px] text-[var(--ink-3)]">{formatBytes(cPdf.size)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={clearPdf}
                      className="rounded-lg p-1.5 text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer"
                      title="Retirer le PDF"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--ink-3)]">Aucun fichier sélectionné (3 Mo max)</span>
                )}
              </div>
            </div>
          </div>

          <button type="submit" disabled={busy} className="estm-btn-primary min-h-[44px] px-6 py-2.5 text-sm cursor-pointer">
            {busy ? 'Ajout en cours...' : 'Ajouter le candidat'}
          </button>
        </form>
      )}

      {/* Supervisor stats */}
      {isSupervisor && election.by_level.length > 0 && (
        <div className="estm-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Award className="h-4 w-4 text-[var(--blue)]" /> Participation par promotion
          </h2>
          <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
            {election.by_level.map((b) => (
              <div key={b.level} className="estm-card-soft p-3 text-xs tabular-nums">
                <div className="font-bold">{b.level}</div>
                <div className="text-[var(--ink-2)]">
                  {b.done} / {b.total} ({b.total > 0 ? Math.round((b.done * 100) / b.total) : 0} %)
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {isSupervisor && election.voters_list && election.voters_list.length > 0 && (
        <div className="estm-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Eye className="h-4 w-4 text-[var(--blue)]" /> Liste d’émargement ({election.voters_list.length})
          </h2>
          <div className="max-h-72 overflow-y-auto text-xs divide-y divide-[var(--line)]">
            {election.voters_list.map((v, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div>
                    <strong>{v.name}</strong> · {v.promo} {v.klass}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--ink-2)]">
                    {v.email && <span>{v.email}</span>}
                    {v.kairos_id && (
                      <span className="font-mono font-semibold text-[var(--blue)]">Kairos : {v.kairos_id}</span>
                    )}
                  </div>
                </div>
                <span className="text-[var(--ink-3)] tabular-nums shrink-0">{frDateTime(v.voted_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmVoteChoice)}
        title="Confirmer ton vote ?"
        message={`Tu vas voter pour « ${confirmVoteChoice?.label || ''} ». Ce choix est secret et définitif.`}
        confirmLabel="Confirmer mon vote"
        onConfirm={castVote}
        onCancel={() => setConfirmVoteChoice(null)}
      />

      <ConfirmModal
        open={confirmReset}
        title="Réinitialiser le scrutin ?"
        message="Tous les candidats et bulletins de ce scrutin seront supprimés définitivement."
        confirmLabel="Réinitialiser"
        danger
        onConfirm={deleteElection}
        onCancel={() => setConfirmReset(false)}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteCand)}
        title="Retirer ce candidat ?"
        message={`Voulez-vous retirer « ${confirmDeleteCand?.name || ''} » du scrutin ?`}
        confirmLabel="Retirer"
        danger
        onConfirm={deleteCandidate}
        onCancel={() => setConfirmDeleteCand(null)}
      />

      {/* Full-size candidate portrait lightbox */}
      {photoZoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setPhotoZoom(null)}
        >
          <div
            className="estm-card max-w-xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <div className="min-w-0">
                <div className="font-display text-base font-bold truncate">{photoZoom.name}</div>
                {photoZoom.klass && <div className="text-xs font-semibold text-[var(--blue)]">{photoZoom.klass}</div>}
              </div>
              <button
                type="button"
                onClick={() => setPhotoZoom(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl hover:bg-[var(--paper-2)] cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-[#0b1038] flex items-center justify-center max-h-[75dvh] overflow-hidden">
              <img
                src={photoZoom.url}
                alt={photoZoom.name}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {pdfPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          onClick={() => setPdfPreview(null)}
        >
          <div
            className="estm-card flex h-[88dvh] w-full max-w-4xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
              <span className="font-bold text-sm truncate min-w-0 flex-1">{pdfPreview.name}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`${pdfPreview.url}?download=1`}
                  download={pdfPreview.name}
                  className="rounded-lg bg-[var(--paper-2)] px-3 py-1.5 text-xs font-semibold"
                >
                  Télécharger
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreview(null)}
                  aria-label="Fermer l'aperçu PDF"
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--paper-2)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe src={pdfPreview.url} title={pdfPreview.name} className="flex-1 w-full bg-white" />
          </div>
        </div>
      )}
    </div>
  );
}
