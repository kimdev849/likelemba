import { Link } from 'react-router-dom';
import { Badge, Card, Empty, ErrorBanner, Kv, Loading, useApi } from '../components';
import { fmtAmount, fmtDateTime } from '../utils';

export default function OverviewPage() {
  const { data, error, loading, reload } = useApi<any>('/admin/overview');

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Empty />;

  const stats: Array<{ title: string; rows: Array<{ k: string; v: string }>; to: string }> = [
    {
      title: 'Utilisateurs',
      to: '/users',
      rows: [
        { k: 'Total', v: String(data.users.total) },
        { k: 'Actifs', v: String(data.users.active) },
        { k: 'Suspendus', v: String(data.users.suspended) },
        { k: 'Administrateurs', v: String(data.users.admins) },
      ],
    },
    {
      title: 'Groupes',
      to: '/groups',
      rows: [
        { k: 'Total', v: String(data.groups.total) },
        { k: 'Actifs', v: String(data.groups.active) },
        { k: 'En préparation', v: String(data.groups.preparing) },
        { k: 'Terminés', v: String(data.groups.completed) },
        { k: 'Cycles actifs', v: String(data.cycles.active) },
      ],
    },
    {
      title: 'Paiements',
      to: '/payments',
      rows: [
        { k: 'Total', v: String(data.payments.total) },
        { k: 'En attente', v: String(data.payments.pending) },
        { k: 'Confirmés', v: String(data.payments.succeeded) },
        { k: 'Échoués / expirés', v: String(data.payments.failed) },
        { k: 'Collecté', v: fmtAmount(data.payments.collected, data.payments.currency) },
        { k: 'Frais', v: fmtAmount(data.payments.fees, data.payments.currency) },
      ],
    },
    {
      title: 'Versements',
      to: '/payouts',
      rows: [
        { k: 'Total', v: String(data.payouts.total) },
        { k: 'En attente', v: String(data.payouts.pending) },
        { k: 'Versés', v: String(data.payouts.succeeded) },
        { k: 'Échoués / expirés', v: String(data.payouts.failed) },
        { k: 'Total versé', v: fmtAmount(data.payouts.paidOut, data.payouts.currency) },
      ],
    },
    {
      title: 'Réclamations',
      to: '/complaints',
      rows: [
        { k: 'Total', v: String(data.complaints.total) },
        { k: 'Ouvertes', v: String(data.complaints.open) },
        { k: 'Résolues', v: String(data.complaints.resolved) },
        { k: 'Rejetées', v: String(data.complaints.rejected) },
      ],
    },
    {
      title: 'Webhooks',
      to: '/webhooks',
      rows: [
        { k: 'Total', v: String(data.webhooks.total) },
        { k: '24 dernières heures', v: String(data.webhooks.last24h) },
        { k: 'Non traités', v: String(data.webhooks.unprocessed) },
        { k: 'Associés à un paiement', v: String(data.webhooks.matched) },
      ],
    },
  ];

  return (
    <div className="stack">
      <section className="hero-band">
        <div className="hero-band-top">
          <div>
            <span className="hero-eyebrow">Vue d’ensemble</span>
            <h1>Tableau de bord LIKELEMBA+</h1>
            <p className="sub">Données réelles de la plateforme, mises à jour à chaque actualisation.</p>
          </div>
          <button type="button" className="btn" onClick={reload} disabled={loading}>
            {loading ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>
        <div className="hero-metrics">
          <div className="hero-metric">
            <span>Utilisateurs</span>
            <strong>{data.users.total}</strong>
          </div>
          <div className="hero-metric">
            <span>Groupes</span>
            <strong>{data.groups.total}</strong>
          </div>
          <div className="hero-metric">
            <span>Collecté</span>
            <strong>{fmtAmount(data.payments.collected, data.payments.currency)}</strong>
          </div>
          <div className="hero-metric">
            <span>Réclamations ouvertes</span>
            <strong>{data.complaints.open}</strong>
          </div>
        </div>
      </section>

      <div className="grid-stats">
        {stats.map((s) => (
          <section key={s.title} className="card stat-card">
            <header className="card-head">
              <h2>{s.title}</h2>
              <Link to={s.to} className="link">
                Voir
              </Link>
            </header>
            <div className="card-body">
              <Kv items={s.rows} />
            </div>
          </section>
        ))}
      </div>

      <div className="grid-2">
        <Card title="Derniers paiements">
          {data.recentPayments.length === 0 ? (
            <Empty />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Utilisateur</th>
                  <th>Montant</th>
                  <th>Statut</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recentPayments.map((p: any) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/payments/${p.id}`} className="link mono">
                        {p.reference}
                      </Link>
                    </td>
                    <td>
                      {p.userName ?? p.userPhone}
                      <div className="muted small">{p.groupName}</div>
                    </td>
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
        </Card>

        <Card title="Derniers versements">
          {data.recentPayouts.length === 0 ? (
            <Empty />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Bénéficiaire</th>
                  <th>Montant</th>
                  <th>Statut</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recentPayouts.map((p: any) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/payouts/${p.id}`} className="link mono">
                        {p.reference}
                      </Link>
                    </td>
                    <td>
                      {p.beneficiaryName}
                      <div className="muted small">
                        {p.groupName}
                        {p.turnNumber ? ` — tour ${p.turnNumber}` : ''}
                      </div>
                    </td>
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
        </Card>
      </div>

      <Card title="Réclamations ouvertes">
        {data.recentComplaints.length === 0 ? (
          <Empty>Aucune réclamation ouverte.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Référence</th>
                <th>Utilisateur</th>
                <th>Catégorie</th>
                <th>Statut</th>
                <th>Description</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {data.recentComplaints.map((c: any) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/complaints/${c.id}`} className="link mono">
                      {c.reference}
                    </Link>
                  </td>
                  <td>
                    {c.userName}
                    <div className="muted small">{c.userPhone}</div>
                  </td>
                  <td>{c.category}</td>
                  <td>
                    <Badge value={c.status} />
                  </td>
                  <td className="truncate">{c.description}</td>
                  <td>{fmtDateTime(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
