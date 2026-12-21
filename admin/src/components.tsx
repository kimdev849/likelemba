import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, api } from './api';
import { label, toneFor } from './utils';

export type PageMeta = { page: number; limit: number; total: number; totalPages: number };

export function Badge({ value }: { value: string | null | undefined }) {
  return <span className={`badge badge-${toneFor(value)}`}>{label(value)}</span>;
}

export function Card({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null;
  let text = 'Une erreur est survenue.';
  if (error instanceof ApiError) {
    text = error.message;
    if (Array.isArray(error.details) && error.details.length > 0) {
      const extra = error.details
        .map((d: any) => (d?.field ? `${d.field} : ${d.message}` : d?.message))
        .filter(Boolean)
        .join(' — ');
      if (extra) text = `${text} (${extra})`;
    }
  } else if (error instanceof Error) {
    text = error.message;
  }
  return <div className="banner banner-error">{text}</div>;
}

export function InfoBanner({ children }: { children: ReactNode }) {
  return <div className="banner banner-info">{children}</div>;
}

export function Loading() {
  return <div className="loading">Chargement…</div>;
}

export function Empty({ children = 'Aucune donnée.' }: { children?: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) {
      setData(null);
      setMeta(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<{ data: T; meta?: PageMeta }>(path)
      .then((res) => {
        if (cancelled) return;
        setData(res.data);
        setMeta(res.meta ?? null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, meta, error, loading, reload };
}

export function Pagination({
  meta,
  onPage,
}: {
  meta: PageMeta | null;
  onPage: (page: number) => void;
}) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="pagination">
      <span>
        Page {meta.page} / {meta.totalPages} — {meta.total} résultat{meta.total > 1 ? 's' : ''}
      </span>
      <div className="pagination-buttons">
        <button type="button" className="btn" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
          Précédent
        </button>
        <button type="button" className="btn" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
          Suivant
        </button>
      </div>
    </div>
  );
}

export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function Field({ label: text, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{text}</span>
      {children}
    </label>
  );
}

export function Kv({ items }: { items: Array<{ k: string; v: ReactNode }> }) {
  return (
    <dl className="kv">
      {items.map((item) => (
        <div key={item.k} className="kv-row">
          <dt>{item.k}</dt>
          <dd>{item.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="filters">{children}</div>;
}
