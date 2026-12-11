import React, { useState } from 'react';
import { Download, FileText, Paperclip, X } from 'lucide-react';
import { formatBytes, ROLE_LABELS, SUBJECT_HEX } from '../../models/apiClient';
import type { Subject, UploadedFile } from '../../models/types';

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const parts = (name || 'E').trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
      : (parts[0]?.slice(0, 2) || 'E').toUpperCase();

  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  const bg = SUBJECT_HEX[hash % SUBJECT_HEX.length];

  const cls =
    size === 'sm'
      ? 'h-7 w-7 text-[11px]'
      : size === 'lg'
        ? 'h-12 w-12 text-base'
        : 'h-9 w-9 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold text-white select-none ${cls}`}
      style={{ backgroundColor: bg }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function ClassBadge({
  klass,
  role,
  staffRole,
}: {
  klass?: string;
  role?: string;
  staffRole?: string;
}) {
  const items: string[] = [];
  if (klass) items.push(`Classe ${klass}`);
  if (role && role !== 'student') {
    if (role === 'staff' && staffRole) {
      items.push(staffRole === 'accueil' ? 'Accueil' : 'Communication');
    } else {
      items.push(ROLE_LABELS[role] || role);
    }
  }
  if (items.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-3)]">
      {items.join(' · ')}
    </span>
  );
}

export function SubjectChip({ subject }: { subject?: Subject | null }) {
  if (!subject) return null;
  const color = SUBJECT_HEX[subject.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0];
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[11px] font-bold"
      style={{ color }}
    >
      {subject.name}
      {subject.semester ? <span className="opacity-75">· {subject.semester}</span> : null}
    </span>
  );
}

function renderInlineText(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/[^\s<>()]+)/g);
  return tokens.map((tok, i) => {
    const k = `${keyPrefix}-${i}`;
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
      return (
        <code
          key={k}
          className="rounded bg-[var(--paper-2)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--blue)]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
      return (
        <strong key={k} className="font-semibold text-[var(--ink)]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (/^https?:\/\//i.test(tok)) {
      return (
        <a
          key={k}
          href={tok}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--blue)] underline underline-offset-2 break-all hover:opacity-80"
        >
          {tok}
        </a>
      );
    }
    return <React.Fragment key={k}>{tok}</React.Fragment>;
  });
}

export function MarkdownBody({ text, className = '' }: { text: string; className?: string }) {
  if (!text) return null;
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className={`min-w-0 max-w-full space-y-2 text-sm leading-relaxed text-[var(--ink-2)] ${className}`}>
      {blocks.map((blk, idx) => {
        if (blk.startsWith('```') && blk.endsWith('```') && blk.length >= 6) {
          const inner = blk.slice(3, -3).replace(/^[a-z0-9_-]+\n/i, '');
          return (
            <pre
              key={idx}
              className="max-w-full overflow-x-auto rounded-xl border border-[var(--line)] bg-[#0f1738] p-3 font-mono text-xs text-slate-100"
            >
              <code>{inner.trim()}</code>
            </pre>
          );
        }
        const lines = blk.split('\n');
        return (
          <div key={idx} className="space-y-1">
            {lines.map((line, li) => (
              <p key={li} className="whitespace-pre-wrap break-words">
                {renderInlineText(line, `${idx}-${li}`)}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function FileAttachments({ files }: { files?: UploadedFile[] }) {
  const [lightbox, setLightbox] = useState<UploadedFile | null>(null);
  if (!files || files.length === 0) return null;

  return (
    <>
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        {files.map((f) => {
          const url = `/api/files/${f.id}`;
          if (f.kind === 'image') {
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setLightbox(f)}
                className="group relative max-w-full overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--paper-2)] cursor-pointer"
              >
                <img
                  src={url}
                  alt={f.name}
                  className="h-36 w-auto max-w-full sm:max-w-[260px] object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </button>
            );
          }
          if (f.kind === 'video') {
            return (
              <div key={f.id} className="max-w-full overflow-hidden rounded-xl border border-[var(--line)] bg-black">
                <video
                  src={url}
                  controls
                  preload="metadata"
                  className="max-h-60 max-w-full rounded-xl"
                />
              </div>
            );
          }
          return (
            <a
              key={f.id}
              href={`${url}?download=1`}
              download={f.name}
              className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--blue)] transition-colors"
            >
              <FileText className="h-4 w-4 text-[var(--blue)] shrink-0" />
              <span className="min-w-0 max-w-[160px] sm:max-w-[220px] truncate">{f.name}</span>
              <span className="text-[10px] text-[var(--ink-3)] tabular-nums shrink-0">{formatBytes(f.size)}</span>
              <Download className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0" />
            </a>
          );
        })}
      </div>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Fermer l'image"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={`/api/files/${lightbox.id}`}
            alt={lightbox.name}
            className="max-h-[88dvh] max-w-[92vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}

export function FilePicker({
  files,
  onChange,
  accept = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip',
  max = 3,
  label = 'Joindre un fichier (3 Mo max)',
}: {
  files: File[];
  onChange: (next: File[]) => void;
  accept?: string;
  max?: number;
  label?: string;
}) {
  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const incoming = Array.from(e.target.files);
    const merged = [...files, ...incoming].slice(0, max);
    onChange(merged);
    e.target.value = '';
  };

  return (
    <div className="min-w-0 space-y-2">
      <label className="inline-flex max-w-full items-center gap-2 rounded-xl border border-dashed border-[var(--line-2)] bg-[var(--paper-2)]/60 px-3 py-2 text-xs font-semibold text-[var(--ink-2)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer transition-colors min-h-[40px]">
        <Paperclip className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
        <input type="file" accept={accept} multiple={max > 1} className="hidden" onChange={handleSelect} />
      </label>

      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {files.map((f, idx) => (
            <span
              key={`${f.name}-${idx}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-[var(--paper-2)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]"
            >
              <span className="min-w-0 max-w-[140px] sm:max-w-[200px] truncate">{f.name}</span>
              <span className="text-[10px] text-[var(--ink-3)] shrink-0">({formatBytes(f.size)})</span>
              <button
                type="button"
                onClick={() => onChange(files.filter((_, i) => i !== idx))}
                className="text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer shrink-0 p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirmer',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" onClick={onCancel}>
      <div className="estm-card w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-bold text-[var(--ink)]">{title}</h3>
        <p className="mt-2 text-sm text-[var(--ink-2)]">{message}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-xl border border-[var(--line-2)] px-4 py-2 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--paper-2)] cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold text-white cursor-pointer ${
              danger ? 'bg-[var(--bad)] hover:opacity-90' : 'bg-[var(--blue)] hover:bg-[var(--blue-2)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="estm-card flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--blue-soft)] text-[var(--blue)]">
        {icon}
      </div>
      <p className="font-display text-base font-bold text-[var(--ink)]">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-[var(--ink-3)]">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
