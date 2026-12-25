import type { ReactNode } from 'react';

export function fmtCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  if (abs >= 1_000) return `${(value / 1_000).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} k`;
  return value.toLocaleString('fr-FR');
}

type SeriesPoint = { day: string; collected: number; paidOut: number };

function shortDay(day: string): string {
  const parts = day.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : day;
}

/** Two-line SVG chart: collected payments vs paid-out payouts per day. */
export function MoneyTrendChart({ data }: { data: SeriesPoint[] }) {
  const width = 760;
  const height = 230;
  const pad = { top: 16, right: 16, bottom: 28, left: 58 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  if (data.length === 0) return <div className="empty">Aucune donnée sur la période.</div>;

  const rawMax = Math.max(0, ...data.map((d) => Math.max(d.collected, d.paidOut)));
  const max = rawMax < 4 ? 4 : rawMax;
  const x = (i: number) => pad.left + (data.length === 1 ? innerW / 2 : (i * innerW) / (data.length - 1));
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const linePath = (pick: (p: SeriesPoint) => number) =>
    data.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(pick(p)).toFixed(1)}`).join(' ');
  const areaPath = `${linePath((p) => p.collected)} L${x(data.length - 1).toFixed(1)},${(pad.top + innerH).toFixed(1)} L${x(0).toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`;

  const gridValues = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(max * r));
  const uniqueGrid = gridValues.filter((v, i) => gridValues.indexOf(v) === i);
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

  return (
    <div className="chart-wrap">
      <div className="legend">
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: 'var(--primary)' }} /> Collecté
        </span>
        <span className="legend-item">
          <span className="legend-swatch" style={{ background: '#d97706' }} /> Versé
        </span>
        <span className="muted small">Montants en FCFA par jour</span>
      </div>
      <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Évolution des montants collectés et versés">
        {uniqueGrid.map((g) => (
          <g key={g}>
            <line x1={pad.left} x2={width - pad.right} y1={y(g)} y2={y(g)} stroke="#e8eee8" strokeWidth="1" />
            <text x={pad.left - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill="#7b8a80">
              {fmtCompact(g)}
            </text>
          </g>
        ))}
        <path d={areaPath} fill="rgba(21, 128, 61, 0.10)" />
        <path d={linePath((p) => p.paidOut)} fill="none" stroke="#d97706" strokeWidth="2" strokeDasharray="5 3" />
        <path d={linePath((p) => p.collected)} fill="none" stroke="var(--primary)" strokeWidth="2.5" />
        {data.map((p, i) =>
          i % labelEvery === 0 || i === data.length - 1 ? (
            <text key={p.day} x={x(i)} y={height - 8} textAnchor="middle" fontSize="11" fill="#7b8a80">
              {shortDay(p.day)}
            </text>
          ) : null,
        )}
        {data.map((p, i) => (
          <g key={`pt-${p.day}`}>
            <circle cx={x(i)} cy={y(p.collected)} r="2.5" fill="var(--primary)">
              <title>
                {p.day} — collecté {p.collected.toLocaleString('fr-FR')} FCFA
              </title>
            </circle>
            <circle cx={x(i)} cy={y(p.paidOut)} r="2.5" fill="#d97706">
              <title>
                {p.day} — versé {p.paidOut.toLocaleString('fr-FR')} FCFA
              </title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  );
}

type BarPoint = { day: string; value: number; value2?: number };

/** Compact daily column chart (e.g. payments count, successful payments). */
export function DailyBars({
  data,
  title,
  legendPrimary = 'Total',
  legendSecondary = 'Confirmés',
}: {
  data: BarPoint[];
  title: string;
  legendPrimary?: string;
  legendSecondary?: string;
}) {
  if (data.length === 0) return <div className="empty">Aucune donnée.</div>;
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.value2 ?? 0)));
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  return (
    <div className="chart-wrap">
      <div className="bars" role="img" aria-label={title}>
        {data.map((d, i) => (
          <div
            key={d.day}
            className="bar-col"
            title={`${d.day} : ${d.value}${d.value2 !== undefined ? ` (${d.value2} confirmés)` : ''}`}
          >
            <div className="bar-stack">
              {d.value2 !== undefined ? (
                <div className="bar bar-secondary" style={{ height: `${(d.value2 / max) * 100}%` }} />
              ) : null}
              <div className="bar bar-primary" style={{ height: `${((d.value - (d.value2 ?? 0)) / max) * 100}%` }} />
            </div>
            <span className="bar-label">{i % labelEvery === 0 || i === data.length - 1 ? shortDay(d.day).slice(0, 5) : ''}</span>
          </div>
        ))}
      </div>
      <div className="legend">
        <span className="legend-item">
                      <span className="legend-swatch" style={{ background: 'var(--primary)' }} /> {legendPrimary}
          </span>
        {data.some((d) => d.value2 !== undefined) ? (
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#8fd6a6' }} /> {legendSecondary}
          </span>
        ) : null}
        <span className="muted small">Maximum : {max} / jour</span>
      </div>
    </div>
  );
}

export function BarList({
  items,
  renderValue,
}: {
  items: Array<{ key: string; label: string; value: number; secondary?: ReactNode }>;
  renderValue?: (item: { key: string; label: string; value: number }) => ReactNode;
}) {
  if (items.length === 0) return <div className="empty">Aucune donnée sur la période.</div>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bar-list">
      {items.map((item) => (
        <div key={item.key} className="bar-list-row">
          <div className="bar-list-head">
            <span>{item.label}</span>
            <span className="bar-list-value">{renderValue ? renderValue(item) : item.value.toLocaleString('fr-FR')}</span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} />
          </div>
          {item.secondary ? <div className="muted small">{item.secondary}</div> : null}
        </div>
      ))}
    </div>
  );
}
