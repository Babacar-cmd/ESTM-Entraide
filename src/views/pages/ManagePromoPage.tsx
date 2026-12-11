import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  apiFetch,
  formatSemesterLabel,
  getDefaultSemesterForLevel,
  getOrderedSemestersForLevel,
  SUBJECT_HEX,
} from '../../models/apiClient';
import type { AppBootstrap, Subject } from '../../models/types';
import { ConfirmModal, EmptyState } from '../components/UiPrimitives';

export function ManagePromoPage({
  bootstrap,
  onRefreshBootstrap,
  onToast,
}: {
  bootstrap: AppBootstrap;
  onRefreshBootstrap: () => Promise<void>;
  onToast: (msg: string, type?: 'ok' | 'err') => void;
}) {
  const me = bootstrap.user;
  const activePromo = bootstrap.promotions.find((p) => p.code === bootstrap.space);
  const canManage =
    Boolean(me) &&
    !bootstrap.lean_view &&
    ((me!.role === 'manager' && me!.level === bootstrap.space) || (me!.role === 'admin' && bootstrap.space !== 'ADM'));

  const semesterOptions = useMemo(
    () => getOrderedSemestersForLevel(activePromo?.level),
    [activePromo?.level]
  );

  const [name, setName] = useState('');
  const [semester, setSemester] = useState<string>(() => getDefaultSemesterForLevel(activePromo?.level));
  const [description, setDescription] = useState('');
  const [hue, setHue] = useState<number>(0);
  const [creating, setCreating] = useState(false);

  const [semesterFilter, setSemesterFilter] = useState<string>('ALL');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editHue, setEditHue] = useState<number>(0);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableSemesters = useMemo(() => {
    const present = new Set<string>();
    for (const s of bootstrap.subjects) {
      present.add((s.semester || '').trim());
    }
    const ordered: Array<{ value: string; label: string; count: number }> = [];
    for (const opt of semesterOptions) {
      if (present.has(opt.value)) {
        const count = bootstrap.subjects.filter((s) => (s.semester || '').trim() === opt.value).length;
        ordered.push({ value: opt.value, label: opt.value || 'Annuel / Non précisé', count });
        present.delete(opt.value);
      }
    }
    for (const extra of present) {
      const count = bootstrap.subjects.filter((s) => (s.semester || '').trim() === extra).length;
      ordered.push({ value: extra, label: extra || 'Annuel / Non précisé', count });
    }
    return ordered;
  }, [bootstrap.subjects, semesterOptions]);

  const filteredSubjects = useMemo(() => {
    if (semesterFilter === 'ALL') return bootstrap.subjects;
    return bootstrap.subjects.filter((s) => (s.semester || '').trim() === semesterFilter);
  }, [bootstrap.subjects, semesterFilter]);

  if (!canManage) {
    return (
      <EmptyState
        icon={<BookOpen className="h-6 w-6" />}
        title="Gestion réservée au responsable de promotion"
        hint="Seul le délégué nommé pour cette promotion (ou un administrateur) peut ajouter ou retirer des matières."
      />
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await apiFetch('/api/promo/subjects', {
        method: 'POST',
        body: {
          action: 'create',
          promo: bootstrap.space,
          name,
          semester,
          description,
          hue,
        },
      });
      setName('');
      setDescription('');
      setHue((prev) => (prev + 1) % SUBJECT_HEX.length);
      onToast('Matière ajoutée à la promotion.');
      await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (s: Subject) => {
    setEditingId(s.id);
    setEditName(s.name);
    setEditSemester((s.semester || '').trim());
    setEditDescription(s.description || '');
    setEditHue(s.hue % SUBJECT_HEX.length);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || savingEdit) return;
    setSavingEdit(true);
    try {
      await apiFetch('/api/promo/subjects', {
        method: 'POST',
        body: {
          action: 'update',
          promo: bootstrap.space,
          id: editingId,
          name: editName,
          semester: editSemester,
          description: editDescription,
          hue: editHue,
        },
      });
      setEditingId(null);
      onToast('Matière mise à jour.');
      await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiFetch('/api/promo/subjects', {
        method: 'POST',
        body: {
          action: 'delete',
          promo: bootstrap.space,
          id: deleteTarget.id,
        },
      });
      if (editingId === deleteTarget.id) setEditingId(null);
      setDeleteTarget(null);
      onToast('Matière retirée de la promotion.');
      await onRefreshBootstrap();
    } catch (ex) {
      onToast((ex as Error).message, 'err');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[var(--ink)]">
            Gérer ma promotion · {activePromo?.name || bootstrap.space}
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[var(--ink-2)]">
            Ajoute, organise par semestre ou retire les matières affichées dans les salons, l’entraide et les ressources de ta promotion.
          </p>
        </div>
        <div className="font-mono text-xs font-semibold text-[var(--ink-3)] tabular-nums shrink-0">
          {bootstrap.subjects.length} matière{bootstrap.subjects.length > 1 ? 's' : ''} active{bootstrap.subjects.length > 1 ? 's' : ''}
        </div>
      </div>

      {/* Add Subject Form */}
      <form onSubmit={handleCreate} className="estm-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
          <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ink)]">
            Ajouter une matière
          </h2>
          <span className="text-[11px] font-medium text-[var(--ink-3)]">
            Promotion {activePromo?.name || bootstrap.space}
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <label className="mb-1 block text-xs font-bold text-[var(--ink-2)]">Nom de la matière</label>
            <input
              className="estm-input"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Administration Linux, Compilation, Sécurité réseau..."
            />
          </div>

          <div className="sm:col-span-4">
            <label className="mb-1 block text-xs font-bold text-[var(--ink-2)]">Semestre</label>
            <select
              className="estm-input"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
            >
              {semesterOptions.map((opt) => (
                <option key={opt.value || 'none'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold text-[var(--ink-2)]">Couleur</label>
            <div className="flex h-[42px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-2.5">
              {SUBJECT_HEX.map((hex, idx) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setHue(idx)}
                  aria-label={`Couleur ${idx + 1}`}
                  className={`h-4 w-4 rounded-full cursor-pointer transition-transform ${
                    hue === idx ? 'scale-125 ring-2 ring-[var(--ink)] ring-offset-1 ring-offset-[var(--paper-2)]' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
          <div className="flex-1 min-w-0">
            <label className="mb-1 block text-xs font-bold text-[var(--ink-2)]">Description courte (optionnel)</label>
            <input
              className="estm-input"
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Thèmes clés du cours, TP ou prérequis..."
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="estm-btn-primary inline-flex min-h-[42px] items-center justify-center gap-1.5 px-5 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? 'Ajout...' : 'Ajouter la matière'}</span>
          </button>
        </div>
      </form>

      {/* Subjects List with Semester Filter */}
      <div className="estm-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[var(--line)]">
          <h2 className="font-display text-sm sm:text-base font-bold text-[var(--ink)]">
            Matières de la promotion
          </h2>

          {availableSemesters.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSemesterFilter('ALL')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  semesterFilter === 'ALL'
                    ? 'bg-[var(--blue)] text-white'
                    : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                Toutes ({bootstrap.subjects.length})
              </button>
              {availableSemesters.map((sem) => (
                <button
                  key={sem.value || 'none'}
                  type="button"
                  onClick={() => setSemesterFilter(sem.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    semesterFilter === sem.value
                      ? 'bg-[var(--blue)] text-white'
                      : 'bg-[var(--paper-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sem.label} ({sem.count})
                </button>
              ))}
            </div>
          )}
        </div>

        {filteredSubjects.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-[var(--ink)]">Aucune matière dans ce filtre</p>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              Utilise le formulaire ci-dessus pour ajouter une matière et préciser son semestre.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {filteredSubjects.map((s) => {
              const color = SUBJECT_HEX[s.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0];
              const isEditing = editingId === s.id;

              if (isEditing) {
                return (
                  <form key={s.id} onSubmit={handleSaveEdit} className="bg-[var(--paper-2)]/50 p-4 sm:px-5 space-y-3">
                    <div className="grid gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label className="mb-1 block text-[11px] font-bold text-[var(--ink-2)]">Nom</label>
                        <input
                          className="estm-input !py-1.5 !text-xs"
                          required
                          minLength={2}
                          maxLength={80}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-[11px] font-bold text-[var(--ink-2)]">Semestre</label>
                        <select
                          className="estm-input !py-1.5 !text-xs"
                          value={editSemester}
                          onChange={(e) => setEditSemester(e.target.value)}
                        >
                          {semesterOptions.map((opt) => (
                            <option key={opt.value || 'none'} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-bold text-[var(--ink-2)]">Couleur</label>
                        <div className="flex h-[34px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-2">
                          {SUBJECT_HEX.map((hex, idx) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => setEditHue(idx)}
                              aria-label={`Couleur ${idx + 1}`}
                              className={`h-3.5 w-3.5 rounded-full cursor-pointer ${
                                editHue === idx ? 'scale-125 ring-2 ring-[var(--ink)]' : 'opacity-70 hover:opacity-100'
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                      <input
                        className="estm-input !py-1.5 !text-xs flex-1 min-w-0"
                        maxLength={240}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="Description courte (optionnel)"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--blue)] px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <Check className="h-3.5 w-3.5" /> {savingEdit ? '...' : 'Enregistrer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] whitespace-nowrap cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Annuler
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={s.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 hover:bg-[var(--paper-2)]/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-sm text-[var(--ink)] break-words">{s.name}</span>
                        <span className="text-xs font-semibold text-[var(--blue)] whitespace-nowrap">
                          {formatSemesterLabel(s.semester)}
                        </span>
                      </div>
                      {s.description && (
                        <p className="mt-0.5 text-xs text-[var(--ink-3)] break-words">{s.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => startEdit(s)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--line-2)] bg-[var(--paper)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(s)}
                      className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--bad)] hover:bg-[var(--bad-soft)] whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Retirer
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Retirer cette matière ?"
        message={
          deleteTarget
            ? `La matière « ${deleteTarget.name} » sera retirée de la promotion. Les questions et groupes existants resteront visibles sous « Général ».`
            : ''
        }
        confirmLabel={deleting ? 'Suppression...' : 'Retirer'}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
