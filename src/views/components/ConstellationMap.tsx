import { useState } from 'react';
import { SUBJECT_HEX } from '../../models/apiClient';
import type { Promotion, Subject } from '../../models/types';

export function ConstellationMap({
  promo,
  subjects,
  counts,
  onSelectSubject,
}: {
  promo?: Promotion;
  subjects: Subject[];
  counts: Record<number, number>;
  onSelectSubject: (subjectId: number) => void;
}) {
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  if (subjects.length === 0) return null;

  const cx = 280;
  const cy = 162;
  const rx = 186;
  const ry = 104;

  const nodes = subjects.slice(0, 10).map((s, idx, arr) => {
    const angle = (idx / arr.length) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    const color = SUBJECT_HEX[s.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0];
    const activity = counts[s.id] || 0;
    return { subject: s, x, y, color, activity, angle };
  });

  const hovered = nodes.find((n) => n.subject.id === hoveredId) || null;

  return (
    <div className="estm-card relative overflow-hidden p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--line)]">
        <div className="min-w-0">
          <h3 className="font-display text-base font-bold text-[var(--ink)]">Constellation des matières</h3>
          <p className="text-xs text-[var(--ink-3)]">
            <span className="sm:hidden">Touche une matière pour ouvrir son salon</span>
            <span className="hidden sm:inline">Clique sur un nœud pour ouvrir directement le salon de la matière</span>
          </p>
        </div>
        {promo && (
          <span className="text-xs font-semibold text-[var(--blue)] whitespace-nowrap shrink-0">
            {promo.name} · {subjects.length} matières
          </span>
        )}
      </div>

      {/* Mobile touch-friendly subject grid */}
      <div className="mt-3 grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 sm:hidden">
        {subjects.map((s) => {
          const color = SUBJECT_HEX[s.hue % SUBJECT_HEX.length] || SUBJECT_HEX[0];
          const activity = counts[s.id] || 0;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSubject(s.id)}
              className="estm-card-soft flex min-h-[48px] items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:border-[var(--blue)] cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span className="truncate text-xs font-semibold text-[var(--ink)]">
                  {s.name}
                  {s.semester ? <span className="ml-1 font-normal text-[var(--ink-3)]">({s.semester})</span> : null}
                </span>
              </div>
              <span
                className="shrink-0 rounded-md bg-[var(--paper)] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums"
                style={{ color }}
              >
                {activity}
              </span>
            </button>
          );
        })}
      </div>

      <div className="hidden sm:block relative mx-auto mt-3 max-w-[560px]">
        <svg viewBox="0 0 560 326" className="w-full h-auto select-none">
          <defs>
            <radialGradient id="estmHubGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.22" />
              <stop offset="65%" stopColor="var(--gold)" stopOpacity="0.06" />
              <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx={cx} cy={cy} r="96" fill="url(#estmHubGlow)" />

          <ellipse
            cx={cx}
            cy={cy}
            rx={rx * 0.62}
            ry={ry * 0.62}
            fill="none"
            stroke="var(--line)"
            strokeWidth="1"
          />
          <ellipse
            cx={cx}
            cy={cy}
            rx={rx}
            ry={ry}
            fill="none"
            stroke="var(--line-2)"
            strokeDasharray="4 5"
          />

          {nodes.map((n) => {
            const active = hoveredId === n.subject.id;
            return (
              <line
                key={`line-${n.subject.id}`}
                x1={cx}
                y1={cy}
                x2={n.x}
                y2={n.y}
                stroke={n.color}
                strokeOpacity={active ? 0.9 : n.activity > 0 ? 0.48 : 0.22}
                strokeWidth={active ? 2.4 : n.activity > 0 ? 1.8 : 1.15}
                className="transition-opacity duration-150"
              />
            );
          })}

          <g>
            <circle cx={cx} cy={cy} r="36" fill="var(--paper)" stroke="var(--blue)" strokeWidth="2.2" />
            <circle cx={cx} cy={cy} r="42" fill="none" stroke="var(--blue)" strokeOpacity="0.18" strokeWidth="1" />
            <text
              x={cx}
              y={cy - 2}
              textAnchor="middle"
              className="fill-[var(--ink)] font-display text-[11.5px] font-bold"
            >
              {promo?.code || 'ESTM'}
            </text>
            <text x={cx} y={cy + 13} textAnchor="middle" className="fill-[var(--ink-3)] font-mono text-[9px] tabular-nums">
              {subjects.length} matières
            </text>
          </g>

          {nodes.map((n) => {
            const label = n.subject.name.length > 24 ? `${n.subject.name.slice(0, 22)}…` : n.subject.name;
            const active = hoveredId === n.subject.id;
            const isTop = n.y < cy - 12;
            const isBottom = n.y > cy + 12;
            const labelY = isTop ? n.y - 23 : isBottom ? n.y + 30 : n.y + 29;
            return (
              <g
                key={n.subject.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectSubject(n.subject.id)}
                onMouseEnter={() => setHoveredId(n.subject.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(n.subject.id)}
                onBlur={() => setHoveredId(null)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSubject(n.subject.id);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                {active && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.activity > 0 ? 23 : 19}
                    fill={n.color}
                    fillOpacity="0.14"
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={n.activity > 0 ? 17 : 13.5}
                  fill="var(--paper)"
                  stroke={n.color}
                  strokeWidth={active ? 2.8 : 2.1}
                  className="transition-transform duration-150"
                  style={{
                    transform: active ? 'scale(1.12)' : 'scale(1)',
                    transformOrigin: `${n.x}px ${n.y}px`,
                  }}
                />
                <text
                  x={n.x}
                  y={n.y + 3.5}
                  textAnchor="middle"
                  fill={n.color}
                  className="font-mono text-[10px] font-bold tabular-nums"
                >
                  {n.activity > 0 ? n.activity : '·'}
                </text>
                <text
                  x={n.x}
                  y={labelY}
                  textAnchor="middle"
                  className={`text-[10px] font-semibold transition-colors ${
                    active ? 'fill-[var(--blue)]' : 'fill-[var(--ink-2)]'
                  }`}
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="hidden sm:flex mt-2 min-h-[24px] items-center justify-between gap-3 border-t border-[var(--line)] pt-2.5 text-xs">
        {hovered ? (
          <>
            <span className="font-semibold text-[var(--ink)] truncate">
              {hovered.subject.name}
              {hovered.subject.semester ? <span className="ml-1.5 text-[var(--blue)]">({hovered.subject.semester})</span> : null}
            </span>
            <span className="font-mono text-[11px] text-[var(--blue)] tabular-nums shrink-0">
              {hovered.activity} échange{hovered.activity > 1 ? 's' : ''} · Ouvrir le salon →
            </span>
          </>
        ) : (
          <span className="text-[var(--ink-3)]">Survole une matière pour voir son nom complet et son activité.</span>
        )}
      </div>
    </div>
  );
}
