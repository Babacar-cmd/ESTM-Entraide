import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Plus,
  Trash2,
  Trophy,
  Upload,
  Vote,
  X,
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
import type { AppBootstrap, VoteCandidate, VoteElection } from '../../models/types';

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
  const isSupervisor = me.role === 'admin' || (me.role === 'staff' && me.staff_ok === 1);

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

  const exportCsv = () => {
    if (!election) return;
    const rows = [
      ['Candidat', 'Classe', 'Voix'],
      ...election.candidates.map((c) => [c.name, c.klass, String(c.votes ?? 0)]),
      ['Vote blanc', '', String(election.blank_count ?? 0)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resultats-vote-estm.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (loading) return <div className="estm-card h-64 animate-pulse" />;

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
      <div className="space-y-5">
        <div>
          <h1 className="font-display text-2xl font-extrabold">Vote Numérique</h1>
          <p className="text-sm text-[var(--ink-2)]">Scrutin secret et vérifiable pour les élections étudiantes.</p>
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
  const sortedResults = showResults
    ? [...election.candidates].sort((a, b) => (b.votes || 0) - (a.votes || 0))
    : [];
  const totalBallots =
    election.candidates.reduce((acc, c) => acc + (c.votes || 0), 0) + (election.blank_count || 0);
  const topCandidate: VoteCandidate | null =
    election.proclaimed === 1 && sortedResults[0] && (sortedResults[0].votes || 0) > 0 ? sortedResults[0] : null;

  return (
    <div className="space-y-6">
      <div className="estm-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                election.status === 'open'
                  ? 'bg-[var(--ok-soft)] text-[var(--ok)]'
                  : election.status === 'draft'
                    ? 'bg-[var(--gold-soft)] text-[var(--s7)]'
                    : 'bg-[var(--paper-2)] text-[var(--ink-2)]'
              }`}
            >
              {election.status === 'draft'
                ? 'En préparation'
                : election.status === 'open'
                  ? 'Vote ouvert'
                  : election.proclaimed
                    ? 'Résultats proclamés'
                    : 'Vote clos'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-[var(--ink-3)]">
              <Lock className="h-3.5 w-3.5" /> Urne anonyme
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-[var(--ink)]">{election.title}</h1>
          <p className="mt-1 text-xs text-[var(--ink-2)] tabular-nums">
            Participation : <strong>{election.voted_count}</strong> / {election.eligible_count} inscrit(s)
          </p>
        </div>

        {isSupervisor && (
          <div className="flex flex-wrap gap-2">
            {election.status === 'draft' && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => changeStatus('open')}
                className="estm-btn-primary px-4 py-2 text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {actionBusy === 'open' ? 'Ouverture...' : 'Ouvrir le vote'}
              </button>
            )}
            {election.status === 'open' && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => changeStatus('close')}
                className="rounded-xl bg-[var(--bad)] px-4 py-2 text-xs font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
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
                  className="estm-btn-primary px-4 py-2 text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {actionBusy === 'proclaim' || actionBusy === 'hide'
                    ? 'Mise à jour...'
                    : election.proclaimed
                      ? 'Masquer résultats'
                      : 'Proclamer les résultats'}
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
              </>
            )}
            {election.status !== 'open' && (
              <button
                type="button"
                disabled={actionBusy !== null}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] px-3 py-2 text-xs font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" /> Réinitialiser
              </button>
            )}
          </div>
        )}
      </div>

      {topCandidate && (
        <div className="estm-card p-5 bg-gradient-to-r from-[var(--gold-soft)] to-transparent flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gold)] text-[#0f1738] shrink-0">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-[var(--s7)]">Élu(e) à la présidence</div>
            <div className="font-display text-xl font-extrabold text-[var(--ink)]">{topCandidate.name}</div>
            <div className="text-xs text-[var(--ink-2)] tabular-nums">
              {topCandidate.votes} voix ({totalBallots > 0 ? Math.round(((topCandidate.votes || 0) * 100) / totalBallots) : 0} %)
            </div>
          </div>
        </div>
      )}

      {!isSupervisor && election.has_voted && (
        <div className="estm-card p-4 flex items-center gap-2.5 text-sm font-semibold text-[var(--ok)]">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>Ton vote a bien été enregistré dans l’urne secrète.</span>
        </div>
      )}

      {/* Candidates grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {election.candidates.map((c) => {
          const pct = totalBallots > 0 && c.votes !== undefined ? Math.round((c.votes * 100) / totalBallots) : 0;
          return (
            <div key={c.id} className="estm-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  {c.photo_id && (
                    <img
                      src={`/api/files/${c.photo_id}`}
                      alt={c.name}
                      className="h-16 w-16 rounded-2xl object-cover border border-[var(--line)] shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-bold text-[var(--ink)]">{c.name}</h3>
                    {c.klass && <p className="text-xs font-semibold text-[var(--blue)]">{c.klass}</p>}
                    {c.slogan && <p className="mt-1 text-xs italic text-[var(--ink-2)]">« {c.slogan} »</p>}
                  </div>
                </div>

                {c.program && <p className="text-xs leading-relaxed text-[var(--ink-2)] whitespace-pre-wrap">{c.program}</p>}

                <div className="flex flex-wrap items-center gap-2">
                  {c.pdf_file && (
                    <button
                      type="button"
                      onClick={() =>
                        setPdfPreview({ name: c.pdf_file!.name, url: `/api/files/${c.pdf_file!.id}` })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--paper-2)] px-3 py-1.5 text-xs font-semibold text-[var(--blue)] hover:brightness-95 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Programme PDF
                    </button>
                  )}

                  {isSupervisor && election.status !== 'closed' && (
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line-2)] bg-[var(--paper-2)]/60 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer">
                      <Upload className="h-3 w-3" />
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
                      className="text-[11px] font-semibold text-[var(--bad)] hover:underline cursor-pointer"
                    >
                      Retirer PDF
                    </button>
                  )}
                </div>

                {showResults && c.votes !== undefined && (
                  <div className="space-y-1 pt-2">
                    <div className="flex justify-between text-xs font-bold tabular-nums">
                      <span>{c.votes} voix</span>
                      <span>{pct} %</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--paper-2)]">
                      <div className="h-full bg-[var(--blue)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )}
              </div>

              {( (!isSupervisor && election.status === 'open' && !election.has_voted) ||
                (isSupervisor && election.status === 'draft') ) && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
                  {!isSupervisor && election.status === 'open' && !election.has_voted && (
                    <button
                      type="button"
                      onClick={() => setConfirmVoteChoice({ id: c.id, label: c.name })}
                      className="estm-btn-primary w-full py-2.5 text-sm cursor-pointer"
                    >
                      Voter pour {c.name.split(' ')[0]}
                    </button>
                  )}
                  {isSupervisor && election.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCand(c)}
                      className="text-xs font-semibold text-[var(--bad)] hover:underline cursor-pointer"
                    >
                      Retirer ce candidat
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!isSupervisor && election.status === 'open' && !election.has_voted && (
        <div className="estm-card p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold">Vote blanc</div>
            <div className="text-xs text-[var(--ink-3)]">Tu peux déposer un bulletin blanc dans l’urne.</div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmVoteChoice({ id: 'blank', label: 'Vote blanc' })}
            className="rounded-xl border border-[var(--line-2)] px-4 py-2 text-xs font-bold hover:bg-[var(--paper-2)] cursor-pointer"
          >
            Voter blanc
          </button>
        </div>
      )}

      {isSupervisor && election.status === 'draft' && (
        <form onSubmit={addCandidate} noValidate className="estm-card p-5 space-y-4">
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
                <label className="inline-flex items-center gap-2 rounded-xl bg-[var(--blue)] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[var(--blue-2)] transition-colors cursor-pointer">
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
                  <div className="flex items-center gap-2 min-w-0 flex-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5">
                    {cPhotoPreview && (
                      <img
                        src={cPhotoPreview}
                        alt="Aperçu candidat"
                        className="h-8 w-8 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold truncate text-[var(--ink)]">{cPhoto.name}</div>
                      <div className="text-[10px] text-[var(--ink-3)]">{formatBytes(cPhoto.size)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="rounded-lg p-1 text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer"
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
                <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-4 py-2.5 text-xs font-bold text-[var(--ink)] hover:border-[var(--blue)] hover:text-[var(--blue)] transition-colors cursor-pointer">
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
                  <div className="flex items-center gap-2 min-w-0 flex-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5">
                    <FileText className="h-5 w-5 text-[var(--blue)] shrink-0" />
                    <div className="min-w-0 flex-1 text-xs">
                      <div className="font-semibold truncate text-[var(--ink)]">{cPdf.name}</div>
                      <div className="text-[10px] text-[var(--ink-3)]">{formatBytes(cPdf.size)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={clearPdf}
                      className="rounded-lg p-1 text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer"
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

          <button type="submit" disabled={busy} className="estm-btn-primary px-5 py-2.5 text-sm cursor-pointer">
            {busy ? 'Ajout en cours...' : 'Ajouter le candidat'}
          </button>
        </form>
      )}

      {isSupervisor && election.by_level.length > 0 && (
        <div className="estm-card p-5 space-y-3">
          <h2 className="font-display text-base font-bold">Participation par promotion</h2>
          <div className="grid gap-2.5 sm:grid-cols-3 md:grid-cols-4">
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
          <h2 className="font-display text-base font-bold">Liste d’émargement ({election.voters_list.length})</h2>
          <div className="max-h-60 overflow-y-auto text-xs divide-y divide-[var(--line)]">
            {election.voters_list.map((v, idx) => (
              <div key={idx} className="flex items-center justify-between py-2">
                <span>
                  <strong>{v.name}</strong> · {v.promo} {v.klass}
                </span>
                <span className="text-[var(--ink-3)] tabular-nums">{frDateTime(v.voted_at)}</span>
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

      {pdfPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPdfPreview(null)}
        >
          <div
            className="estm-card flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="font-bold text-sm truncate">{pdfPreview.name}</span>
              <div className="flex items-center gap-2">
                <a
                  href={`${pdfPreview.url}?download=1`}
                  download={pdfPreview.name}
                  className="rounded-lg bg-[var(--paper-2)] px-3 py-1 text-xs font-semibold"
                >
                  Télécharger
                </a>
                <button type="button" onClick={() => setPdfPreview(null)} className="p-1 cursor-pointer">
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
