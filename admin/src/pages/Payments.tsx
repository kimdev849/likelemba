import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import {
  Badge,
  Card,
  Empty,
  ErrorBanner,
  FilterBar,
  InfoBanner,
  Kv,
  Loading,
  Pagination,
  buildQuery,
  useApi,
} from '../components';
import { fmtAmount, fmtDateTime, fmtJson, fullName } from '../utils';

function AuditList({ audit }: { audit: any[] }) {
  if (!audit || audit.length === 0) return <Empty>Aucune action journalisée pour cet élément.</Empty>;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Action</th>
          <th>Détail</th>
          <th>Date</th>
        </tr>
      </thead>
      <tbody>
        {audit.map((a) => (
          <tr key={a.id}>
            <td className="mono">{a.action}</td>
            <td>
              <code className="json-inline">{JSON.stringify(a.newValue)}</code>
            </td>
            <td>{fmtDateTime(a.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PaymentsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');
  const [operator, setOperator] = useState('');

  const query = buildQuery({ page, limit: 20, search: applied, status, operator });
  const { data, meta, error, loading } = useApi<any>(`/admin/payments${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Paiements</h1>
          <p className="sub">Transactions Mobile Money des membres.</p>
        </div>
      </div>
      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <input type="search" placeholder="Référence, téléphone ou nom…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              <option value="CREATED">Créé</option>
              <option value="INITIATED">Initié</option>
              <option value="PENDING">En attente</option>
              <option value="SUCCEEDED">Confirmé</option>
              <option value="FAILED">Échoué</option>
              <option value="EXPIRED">Expiré</option>
              <option value="REVERSED">Annulé</option>
              <option value="REFUND_PENDING">Remboursement en cours</option>
              <option value="REFUNDED">Remboursé</option>
            </select>
            <select
              value={operator}
              onChange={(e) => {
                setOperator(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les opérateurs</option>
              <option value="MTN_MOMO">MTN MoMo</option>
              <option value="AIRTEL_MONEY">Airtel Money</option>
            </select>
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>
        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.payments.length === 0 ? (
          <Empty>Aucun paiement trouvé.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Utilisateur</th>
                <th>Groupe</th>
                <th>Opérateur</th>
                <th>Montant</th>
                <th>Total débité</th>
                <th>Statut</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p: any) => (
                <tr key={p.id}>
                  <td>
                    <Link to={`/payments/${p.id}`} className="link mono">
                      {p.reference}
                    </Link>
                  </td>
                  <td>
                    {fullName(p.user.firstName, p.user.lastName, p.user.phone)}
                    <div className="muted small mono">{p.user.phone}</div>
                  </td>
                  <td>{p.groupName}</td>
                  <td>
                    <Badge value={p.operator} />
                  </td>
                  <td>{fmtAmount(p.amount, p.currency)}</td>
                  <td>{fmtAmount(p.totalDebited, p.currency)}</td>
                  <td>
                    <Badge value={p.status} />
                  </td>
                  <td>{fmtDateTime(p.createdAt)}</td>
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

export function PaymentDetailPage() {
  const { paymentId } = useParams();
  const { data, error, loading, reload } = useApi<any>(paymentId ? `/admin/payments/${paymentId}` : null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      const res = await api<any>(`/admin/payments/${paymentId}/verify`, { method: 'POST', body: {} });
      setMessage(res.data.checked ? `Statut mis à jour par le prestataire.` : 'Paiement déjà dans un état final : rien à vérifier.');
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Empty />;
  const p = data.payment;
  const final = ['SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'REFUNDED'].includes(p.status);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/payments" className="link back">
            ← Paiements
          </Link>
          <h1 className="mono">{p.reference}</h1>
          <p className="sub">{p.groupName}</p>
        </div>
        <div className="row gap">
          <Badge value={p.status} />
          <button type="button" className="btn btn-primary" onClick={verify} disabled={busy || final}>
            {busy ? 'Vérification…' : 'Vérifier auprès du prestataire'}
          </button>
        </div>
      </div>

      <ErrorBanner error={actionError} />
      {message && <InfoBanner>{message}</InfoBanner>}

      <div className="grid-2">
        <Card title="Détail du paiement">
          <Kv
            items={[
              { k: 'Référence interne', v: <span className="mono">{p.reference}</span> },
              { k: 'Référence prestataire', v: <span className="mono">{p.providerReference ?? '—'}</span> },
              { k: 'Prestataire', v: p.provider },
              { k: 'Opérateur', v: <Badge value={p.operator} /> },
              { k: 'Numéro débité', v: <span className="mono">{p.phoneMasked}</span> },
              { k: 'Montant', v: fmtAmount(p.amount, p.currency) },
              { k: 'Frais opérateur', v: fmtAmount(p.providerFee, p.currency) },
              { k: 'Frais plateforme', v: fmtAmount(p.platformFee, p.currency) },
              { k: 'Total débité', v: fmtAmount(p.totalDebited, p.currency) },
              { k: 'Statut', v: <Badge value={p.status} /> },
              { k: 'Statut prestataire', v: p.providerStatus ?? '—' },
              { k: 'Motif d’échec', v: p.failureReason ?? '—' },
              { k: 'Créé le', v: fmtDateTime(p.createdAt) },
              { k: 'Mis à jour', v: fmtDateTime(p.updatedAt) },
            ]}
          />
        </Card>

        <div className="stack">
          <Card title="Utilisateur">
            {data.user ? (
              <Kv
                items={[
                  {
                    k: 'Nom',
                    v: (
                      <Link to={`/users/${data.user.id}`} className="link">
                        {fullName(data.user.firstName, data.user.lastName, 'Profil incomplet')}
                      </Link>
                    ),
                  },
                  { k: 'Téléphone', v: <span className="mono">{data.user.phone}</span> },
                  { k: 'Statut du compte', v: <Badge value={data.user.status} /> },
                ]}
              />
            ) : (
              <Empty />
            )}
          </Card>
          <Card title={`Cotisations réglées (${p.items.length})`}>
            {p.items.length === 0 ? (
              <Empty />
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Tête</th>
                    <th>Période</th>
                    <th>Échéance</th>
                    <th>Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((it: any) => (
                    <tr key={it.contributionId}>
                      <td>{it.headNumber}</td>
                      <td>{it.periodNumber}</td>
                      <td>{it.dueDate}</td>
                      <td>{fmtAmount(it.amount, p.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card title="Reçu">
            <pre className="json">{fmtJson(p.receipt)}</pre>
          </Card>
        </div>
      </div>

      <Card title="Journal d'audit">
        <AuditList audit={data.audit} />
      </Card>
    </div>
  );
}

export function PayoutsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');

  const query = buildQuery({ page, limit: 20, search: applied, status });
  const { data, meta, error, loading } = useApi<any>(`/admin/payouts${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Versements</h1>
          <p className="sub">Cagnottes versées aux bénéficiaires des tours.</p>
        </div>
      </div>
      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <input type="search" placeholder="Référence, bénéficiaire ou téléphone…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              <option value="CREATED">À demander</option>
              <option value="INITIATED">Initié</option>
              <option value="PENDING">En cours</option>
              <option value="VERIFICATION_REQUIRED">Vérification requise</option>
              <option value="SUCCEEDED">Versé</option>
              <option value="FAILED">Échoué</option>
              <option value="EXPIRED">Expiré</option>
            </select>
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>
        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.payouts.length === 0 ? (
          <Empty>Aucun versement trouvé.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Bénéficiaire</th>
                <th>Groupe</th>
                <th>Tour</th>
                <th>Montant</th>
                <th>Statut</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.payouts.map((p: any) => (
                <tr key={p.id}>
                  <td>
                    <Link to={`/payouts/${p.id}`} className="link mono">
                      {p.reference}
                    </Link>
                  </td>
                  <td>
                    {fullName(p.beneficiary.firstName, p.beneficiary.lastName, p.beneficiary.phone)}
                    <div className="muted small mono">{p.beneficiary.phone}</div>
                  </td>
                  <td>{p.groupName}</td>
                  <td>{p.turnNumber ?? '—'}</td>
                  <td>{fmtAmount(p.amount, p.currency)}</td>
                  <td>
                    <Badge value={p.status} />
                  </td>
                  <td>{fmtDateTime(p.createdAt)}</td>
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

export function PayoutDetailPage() {
  const { payoutId } = useParams();
  const { data, error, loading, reload } = useApi<any>(payoutId ? `/admin/payouts/${payoutId}` : null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true);
    setActionError(null);
    setMessage(null);
    try {
      const res = await api<any>(`/admin/payouts/${payoutId}/verify`, { method: 'POST', body: {} });
      setMessage(res.data.checked ? 'Statut mis à jour par le prestataire.' : 'Versement déjà dans un état final ou non vérifiable : rien à changer.');
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Empty />;
  const p = data.payout;
  const canVerify = ['PENDING', 'INITIATED'].includes(p.status);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/payouts" className="link back">
            ← Versements
          </Link>
          <h1 className="mono">{p.reference}</h1>
          <p className="sub">
            {p.groupName}
            {p.turnNumber ? ` — tour ${p.turnNumber}` : ''}
          </p>
        </div>
        <div className="row gap">
          <Badge value={p.status} />
          <button type="button" className="btn btn-primary" onClick={verify} disabled={busy || !canVerify}>
            {busy ? 'Vérification…' : 'Vérifier auprès du prestataire'}
          </button>
        </div>
      </div>

      <ErrorBanner error={actionError} />
      {message && <InfoBanner>{message}</InfoBanner>}

      <div className="grid-2">
        <Card title="Détail du versement">
          <Kv
            items={[
              { k: 'Référence interne', v: <span className="mono">{p.reference}</span> },
              { k: 'Référence prestataire', v: <span className="mono">{p.providerReference ?? '—'}</span> },
              { k: 'Prestataire', v: p.provider },
              { k: 'Opérateur', v: p.operator ? <Badge value={p.operator} /> : '—' },
              { k: 'Numéro crédité', v: <span className="mono">{p.phoneMasked ?? '—'}</span> },
              { k: 'Montant net', v: fmtAmount(p.amount, p.currency) },
              { k: 'Frais opérateur', v: fmtAmount(p.providerFee, p.currency) },
              { k: 'Statut', v: <Badge value={p.status} /> },
              { k: 'Statut prestataire', v: p.providerStatus ?? '—' },
              { k: 'Motif d’échec', v: p.failureReason ?? '—' },
              { k: 'Tour', v: p.turnNumber ?? '—' },
              { k: 'Statut du tour', v: <Badge value={p.turnStatus} /> },
              { k: 'Créé le', v: fmtDateTime(p.createdAt) },
              { k: 'Mis à jour', v: fmtDateTime(p.updatedAt) },
            ]}
          />
        </Card>

        <div className="stack">
          <Card title="Bénéficiaire">
            {data.beneficiary ? (
              <Kv
                items={[
                  {
                    k: 'Nom',
                    v: (
                      <Link to={`/users/${data.beneficiary.id}`} className="link">
                        {fullName(data.beneficiary.firstName, data.beneficiary.lastName, 'Profil incomplet')}
                      </Link>
                    ),
                  },
                  { k: 'Téléphone', v: <span className="mono">{data.beneficiary.phone}</span> },
                  { k: 'Statut du compte', v: <Badge value={data.beneficiary.status} /> },
                ]}
              />
            ) : (
              <Empty />
            )}
          </Card>
          <Card title="Reçu">
            <pre className="json">{fmtJson(p.receipt)}</pre>
          </Card>
        </div>
      </div>

      <Card title="Journal d'audit">
        <AuditList audit={data.audit} />
      </Card>
    </div>
  );
}
