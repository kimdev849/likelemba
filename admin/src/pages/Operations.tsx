import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, Empty, ErrorBanner, FilterBar, Loading, Pagination, buildQuery, useApi } from '../components';
import { fmtDateTime, fmtJson, fullName } from '../utils';

export function WebhooksPage() {
  const [page, setPage] = useState(1);
  const [provider, setProvider] = useState('');
  const [result, setResult] = useState('');

  const query = buildQuery({ page, limit: 20, provider, result });
  const { data, meta, error, loading, reload } = useApi<any>(`/admin/webhooks${query}`);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Webhooks</h1>
          <p className="sub">Notifications reçues des prestataires de paiement, vérifiées et stockées.</p>
        </div>
        <button type="button" className="btn" onClick={reload} disabled={loading}>
          {loading ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>
      <Card>
        <FilterBar>
          <div className="filter-form">
            <input type="text" placeholder="Prestataire (ex. sandbox)" value={provider} onChange={(e) => setProvider(e.target.value)} />
            <select
              value={result}
              onChange={(e) => {
                setResult(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les résultats</option>
              <option value="matched">Associé à un paiement</option>
              <option value="not_found">Paiement introuvable</option>
              <option value="unprocessed">Non traité</option>
            </select>
          </div>
        </FilterBar>
        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.webhooks.length === 0 ? (
          <Empty>Aucun webhook reçu.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Reçu le</th>
                <th>Prestataire</th>
                <th>Événement</th>
                <th>Type</th>
                <th>Résultat</th>
                <th>Traité le</th>
                <th>Charge utile</th>
              </tr>
            </thead>
            <tbody>
              {data.webhooks.map((w: any) => (
                <tr key={w.id}>
                  <td>{fmtDateTime(w.createdAt)}</td>
                  <td>
                    <Badge value={w.provider} />
                  </td>
                  <td className="mono small">{w.eventId}</td>
                  <td>{w.eventType ?? '—'}</td>
                  <td>
                    {w.processingResult ? (
                      <span className={`badge badge-${w.processingResult === 'NOT_FOUND' ? 'warn' : 'ok'}`}>{w.processingResult}</span>
                    ) : (
                      <span className="badge badge-muted">En attente</span>
                    )}
                  </td>
                  <td>{fmtDateTime(w.processedAt)}</td>
                  <td>
                    <details>
                      <summary>Voir</summary>
                      <pre className="json">{fmtJson(w.payload)}</pre>
                    </details>
                  </td>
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

const AUDIT_ACTIONS = [
  '',
  'ADMIN_USER_UPDATED',
  'ADMIN_PAYMENT_VERIFIED',
  'ADMIN_PAYOUT_VERIFIED',
  'ADMIN_COMPLAINT_UPDATED',
  'ADMIN_ROLE_GRANTED',
  'ADMIN_ROLE_REVOKED',
  'LOGIN',
  'PAYMENT_CONFIRMED',
  'PAYOUT_CONFIRMED',
];

export function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');

  const query = buildQuery({ page, limit: 30, action, entityType, search: applied });
  const { data, meta, error, loading } = useApi<any>(`/admin/audit-logs${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Journal d'audit</h1>
          <p className="sub">Actions sensibles : qui a fait quoi, quand et pourquoi.</p>
        </div>
      </div>
      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <select
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
            >
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a === '' ? 'Toutes les actions' : a}
                </option>
              ))}
            </select>
            <select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les objets</option>
              <option value="user">Utilisateur</option>
              <option value="group">Groupe</option>
              <option value="cycle">Cycle</option>
              <option value="payment">Paiement</option>
              <option value="payout">Versement</option>
              <option value="complaint">Réclamation</option>
              <option value="session">Session</option>
            </select>
            <input type="search" placeholder="Action, identifiant ou acteur…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>
        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.logs.length === 0 ? (
          <Empty>Aucune entrée d'audit.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Acteur</th>
                <th>Action</th>
                <th>Objet</th>
                <th>Avant</th>
                <th>Après</th>
                <th>Motif</th>
              </tr>
            </thead>
            <tbody>
              {data.logs.map((l: any) => (
                <tr key={l.id}>
                  <td>{fmtDateTime(l.createdAt)}</td>
                  <td>
                    {l.actorId ? (
                      <Link to={`/users/${l.actorId}`} className="link">
                        {fullName(l.actorFirstName, l.actorLastName, l.actorPhone ?? l.actorId)}
                      </Link>
                    ) : (
                      <span className="muted">Système</span>
                    )}
                  </td>
                  <td className="mono small">{l.action}</td>
                  <td>
                    {l.entityType}
                    {l.entityId ? <div className="muted small mono">{l.entityId}</div> : null}
                  </td>
                  <td>
                    {l.oldValue ? <code className="json-inline">{JSON.stringify(l.oldValue)}</code> : '—'}
                  </td>
                  <td>
                    {l.newValue ? <code className="json-inline">{JSON.stringify(l.newValue)}</code> : '—'}
                  </td>
                  <td>{l.reason ?? '—'}</td>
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
