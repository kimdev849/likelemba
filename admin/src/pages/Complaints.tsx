import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import {
  Badge,
  Card,
  Empty,
  ErrorBanner,
  Field,
  FilterBar,
  InfoBanner,
  Kv,
  Loading,
  Pagination,
  buildQuery,
  useApi,
} from '../components';
import { fmtDateTime, fullName, label } from '../utils';

const STATUSES = ['NEW', 'IN_PROGRESS', 'WAITING_INFO', 'RESOLVED', 'REJECTED'];
const CATEGORIES = [
  'PAYMENT_NOT_RECOGNIZED',
  'DOUBLE_CHARGE',
  'PAYOUT_NOT_RECEIVED',
  'WRONG_AMOUNT',
  'WRONG_HEAD',
  'WRONG_TURN_ORDER',
  'GROUP_ACCESS',
  'OTHER',
];

export function ComplaintsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');

  const query = buildQuery({ page, limit: 20, search: applied, status, category });
  const { data, meta, error, loading } = useApi<any>(`/admin/complaints${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Réclamations</h1>
          <p className="sub">Demandes envoyées par les utilisateurs.</p>
        </div>
      </div>
      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <input type="search" placeholder="Référence, utilisateur ou texte…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Toutes les catégories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {label(c)}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>
        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.complaints.length === 0 ? (
          <Empty>Aucune réclamation trouvée.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Utilisateur</th>
                <th>Groupe</th>
                <th>Catégorie</th>
                <th>Description</th>
                <th>Statut</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.complaints.map((c: any) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/complaints/${c.id}`} className="link mono">
                      {c.reference}
                    </Link>
                  </td>
                  <td>
                    {fullName(c.user.firstName, c.user.lastName, c.user.phone)}
                    <div className="muted small mono">{c.user.phone}</div>
                  </td>
                  <td>{c.groupName ?? '—'}</td>
                  <td>{label(c.category)}</td>
                  <td className="truncate">{c.description}</td>
                  <td>
                    <Badge value={c.status} />
                  </td>
                  <td>{fmtDateTime(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination meta={meta} onPage={setPage} />
      </Card>
    </div>
  );
}

export function ComplaintDetailPage() {
  const { complaintId } = useParams();
  const { data, error, loading, reload } = useApi<any>(complaintId ? `/admin/complaints/${complaintId}` : null);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data?.complaint) {
      setStatus(data.complaint.status);
      setResolution(data.complaint.resolution ?? '');
    }
  }, [data]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setMessage(null);
    try {
      const body: Record<string, string> = { status };
      if (note.trim()) body.note = note.trim();
      if (resolution.trim()) body.resolution = resolution.trim();
      await api(`/admin/complaints/${complaintId}`, { method: 'PATCH', body });
      setNote('');
      setMessage('Réclamation mise à jour. L’utilisateur est notifié si le statut change.');
      reload();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Empty />;
  const c = data.complaint;
  const needsResolution = status === 'RESOLVED' || status === 'REJECTED';

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/complaints" className="link back">
            ← Réclamations
          </Link>
          <h1 className="mono">{c.reference}</h1>
          <p className="sub">{label(c.category)}</p>
        </div>
        <Badge value={c.status} />
      </div>

      <div className="grid-2">
        <div className="stack">
          <Card title="Réclamation">
            <Kv
              items={[
                {
                  k: 'Utilisateur',
                  v: (
                    <Link to={`/users/${c.userId}`} className="link">
                      {fullName(c.user.firstName, c.user.lastName, c.user.phone)} — <span className="mono">{c.user.phone}</span>
                    </Link>
                  ),
                },
                { k: 'Groupe', v: c.groupName ?? '—' },
                { k: 'Catégorie', v: label(c.category) },
                { k: 'Statut', v: <Badge value={c.status} /> },
                { k: 'Créée le', v: fmtDateTime(c.createdAt) },
                { k: 'Mise à jour', v: fmtDateTime(c.updatedAt) },
                { k: 'Paiement lié', v: c.paymentId ? <Link to={`/payments/${c.paymentId}`} className="link mono">{c.paymentId}</Link> : '—' },
                { k: 'Versement lié', v: c.payoutId ? <Link to={`/payouts/${c.payoutId}`} className="link mono">{c.payoutId}</Link> : '—' },
                { k: 'Résolution', v: c.resolution ?? '—' },
              ]}
            />
            <div className="complaint-text">
              <h3>Description</h3>
              <p>{c.description}</p>
            </div>
          </Card>

          <Card title={`Historique (${data.events.length})`}>
            <ul className="timeline">
              {data.events.map((ev: any) => (
                <li key={ev.id}>
                  <span className="dot" />
                  <div>
                    <div className="row between">
                      <strong>
                        {label(ev.status)} — {fullName(ev.actorFirstName, ev.actorLastName, 'Système')}
                      </strong>
                      <span className="muted small">{fmtDateTime(ev.createdAt)}</span>
                    </div>
                    <div className="small">{ev.note}</div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card title="Traiter la réclamation">
          <form onSubmit={save} className="form">
            <ErrorBanner error={saveError} />
            {message && <InfoBanner>{message}</InfoBanner>}
            <Field label="Statut">
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {label(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Note interne (ajoutée à l’historique)">
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : contacté le prestataire…" />
            </Field>
            <Field label={`Résolution ${needsResolution ? '(obligatoire)' : '(optionnelle)'}`}>
              <textarea
                rows={4}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="Explique la solution ou le motif du rejet."
                required={needsResolution}
              />
            </Field>
            <p className="hint">
              Le changement de statut notifie l’utilisateur dans l’application. Toute action est inscrite au journal d’audit.
            </p>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
