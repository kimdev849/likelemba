import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ErrorBanner, Loading, useApi } from '../components';
import { BarList, DailyBars, MoneyTrendChart } from '../charts';
import { fmtAmount, fmtDateTime, label } from '../utils';

const PERIODS = [
  { days: 7, label: '7 jours' },
  { days: 30, label: '30 jours' },
  { days: 90, label: '90 jours' },
];

function exportCsv(series: any[], days: number) {
  const header = [
    'date',
    'nouveaux_utilisateurs',
    'nouveaux_groupes',
    'paiements',
    'paiements_confirmes',
    'collecte_fcfa',
    'frais_fcfa',
    'versements',
    'versements_confirmes',
    'verse_fcfa',
    'reclamations',
  ];
  const rows = series.map((d) => [
    d.day,
    d.newUsers,
    d.newGroups,
    d.payments,
    d.successfulPayments,
    d.collected,
    d.fees,
    d.payouts,
    d.successfulPayouts,
    d.paidOut,
    d.complaints,
  ]);
  const csv = [header, ...rows].map((r) => r.join(';')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `likelemba-statistiques-${days}j.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function StatsPage() {
  const [days, setDays] = useState(30);
  const [auto, setAuto] = useState(false);
  const { data, error, loading, reload } = useApi<any>(`/admin/stats?days=${days}`);

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(reload, 30_000);
    return () => window.clearInterval(id);
  }, [auto, reload]);

  const s = data?.summary;

  const kpis: Array<{ label: string; value: string; sub?: string; tone?: string }> = s
    ? [
        {
          label: 'Collecté sur la période',
          value: fmtAmount(s.payments.collected, s.currency),
          sub: `${s.payments.succeeded} paiement${s.payments.succeeded > 1 ? 's' : ''} confirmé${s.payments.succeeded > 1 ? 's' : ''}`,
          tone: 'ok',
        },
        {
          label: 'Versé sur la période',
          value: fmtAmount(s.payouts.paidOut, s.currency),
          sub: `${s.payouts.succeeded} versement${s.payouts.succeeded > 1 ? 's' : ''} confirmé${s.payouts.succeeded > 1 ? 's' : ''}`,
          tone: 'ok',
        },
        {
          label: 'Solde collecté − versé',
          value: fmtAmount(s.net.collectedMinusPaidOut, s.currency),
          sub: 'Trésorerie nette des flux confirmés',
        },
        {
          label: 'Commission LIKELEMBA+',
          value: fmtAmount(s.payments.commission, s.currency),
          sub: `Frais opérateur : ${fmtAmount(s.payments.providerFees, s.currency)}`,
        },
        {
          label: 'Taux de réussite des paiements',
          value: `${s.payments.successRate.toLocaleString('fr-FR')} %`,
          sub: `${s.payments.succeeded} confirmés / ${s.payments.failed} échoués ou expirés`,
          tone: s.payments.successRate >= 80 ? 'ok' : 'warn',
        },
        {
          label: 'Membres ayant payé',
          value: String(s.users.paying),
          sub: `${s.users.new} nouveau${s.users.new > 1 ? 'x' : ''} compte${s.users.new > 1 ? 's' : ''} sur la période`,
        },
        {
          label: 'Groupes actifs',
          value: String(s.groups.active),
          sub: `${s.groups.activeCycles} cycle${s.groups.activeCycles > 1 ? 's' : ''} actif${s.groups.activeCycles > 1 ? 's' : ''} • ${s.groups.activeMembers} membres actifs`,
        },
        {
          label: 'Réclamations ouvertes',
          value: String(s.complaints.open),
          sub: `${s.complaints.new} nouvelle${s.complaints.new > 1 ? 's' : ''} sur la période`,
          tone: s.complaints.open > 0 ? 'warn' : 'ok',
        },
        {
          label: 'Paiements en attente',
          value: fmtAmount(s.payments.pendingAmount, s.currency),
          sub: `${s.payments.pending} paiement${s.payments.pending > 1 ? 's' : ''} en attente`,
        },
        {
          label: 'Versements en attente',
          value: fmtAmount(s.payouts.pendingAmount, s.currency),
          sub: `${s.payouts.pending} versement${s.payouts.pending > 1 ? 's' : ''} en attente`,
        },
      ]
    : [];

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Statistiques</h1>
          <p className="sub">
            Activité réelle de la plateforme
            {data?.period?.from ? ` du ${data.period.from} au ${data.period.to}` : ''}.
          </p>
        </div>
        <div className="row gap">
          <div className="period-tabs" role="group" aria-label="Période">
            {PERIODS.map((p) => (
              <button
                key={p.days}
                type="button"
                className={`btn btn-small${days === p.days ? ' btn-primary' : ''}`}
                onClick={() => setDays(p.days)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <label className="check-label">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto 30 s
          </label>
          <button type="button" className="btn" onClick={() => exportCsv(data?.series ?? [], days)} disabled={!data}>
            Exporter CSV
          </button>
          <button type="button" className="btn" onClick={reload} disabled={loading}>
            {loading ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>
      </div>

      {error ? <ErrorBanner error={error} /> : null}
      {loading && !data ? (
        <Loading />
      ) : !data ? (
        <div className="empty">Aucune donnée.</div>
      ) : (
        <>
          <div className="kpi-grid">
            {kpis.map((k) => (
              <div key={k.label} className="card kpi-card">
                <div className="kpi-label">{k.label}</div>
                <div className={`kpi-value${k.tone ? ` kpi-${k.tone}` : ''}`}>{k.value}</div>
                {k.sub ? <div className="kpi-sub">{k.sub}</div> : null}
              </div>
            ))}
          </div>

          <Card
            title="Collecté vs versé par jour"
            actions={<span className="muted small">Dernière mise à jour : {fmtDateTime(new Date().toISOString())}</span>}
          >
            <MoneyTrendChart data={data.series} />
          </Card>

          <div className="grid-2">
            <Card title="Paiements par jour">
              <DailyBars
                data={data.series.map((d: any) => ({ day: d.day, value: d.payments, value2: d.successfulPayments }))}
                title="Paiements par jour"
                legendPrimary="Total"
                legendSecondary="Confirmés"
              />
            </Card>
            <Card title="Inscriptions et groupes par jour">
              <DailyBars
                data={data.series.map((d: any) => ({ day: d.day, value: d.newUsers, value2: d.newGroups }))}
                title="Nouveaux utilisateurs et groupes par jour"
                legendPrimary="Nouveaux membres"
                legendSecondary="Nouveaux groupes"
              />
            </Card>
          </div>

          <div className="grid-2">
            <Card title="Paiements par opérateur">
              <BarList
                items={data.breakdowns.paymentsByOperator.map((r: any) => ({
                  key: r.key,
                  label: label(r.key),
                  value: r.amount,
                  secondary: `${r.count} paiement${r.count > 1 ? 's' : ''} confirmé${r.count > 1 ? 's' : ''}`,
                }))}
                renderValue={(item) => fmtAmount(item.value, data.summary.currency)}
              />
            </Card>
            <Card title="Paiements par statut">
              <BarList
                items={data.breakdowns.paymentsByStatus.map((r: any) => ({
                  key: r.key,
                  label: label(r.key),
                  value: r.count,
                  secondary: fmtAmount(r.amount, data.summary.currency),
                }))}
              />
            </Card>
            <Card title="Versements par statut">
              <BarList
                items={data.breakdowns.payoutsByStatus.map((r: any) => ({
                  key: r.key,
                  label: label(r.key),
                  value: r.count,
                  secondary: fmtAmount(r.amount, data.summary.currency),
                }))}
              />
            </Card>
            <Card title="Groupes par statut">
              <BarList
                items={data.breakdowns.groupsByStatus.map((r: any) => ({
                  key: r.key,
                  label: label(r.key),
                  value: r.count,
                }))}
              />
            </Card>
            <Card title="Réclamations par catégorie">
              <BarList
                items={data.breakdowns.complaintsByCategory.map((r: any) => ({
                  key: r.key,
                  label: label(r.key),
                  value: r.count,
                }))}
              />
            </Card>
            <Card title="Répartition des utilisateurs">
              <BarList
                items={[
                  { key: 'active', label: 'Actifs', value: data.summary.users.active },
                  { key: 'suspended', label: 'Suspendus', value: data.summary.users.suspended },
                  { key: 'admins', label: 'Administrateurs', value: data.summary.users.admins },
                  { key: 'total', label: 'Total', value: data.summary.users.total },
                ]}
              />
            </Card>
          </div>

          <Card title="Meilleurs groupes sur la période">
            {data.topGroups.length === 0 ? (
              <div className="empty">Aucun paiement confirmé sur la période.</div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Groupe</th>
                    <th>Statut</th>
                    <th>Membres</th>
                    <th>Paiements confirmés</th>
                    <th>Collecté</th>
                    <th>Versé</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topGroups.map((g: any) => (
                    <tr key={g.id}>
                      <td>
                        <Link to={`/groups/${g.id}`} className="link">
                          {g.name}
                        </Link>
                      </td>
                      <td>
                        <Badge value={g.status} />
                      </td>
                      <td>{g.members}</td>
                      <td>{g.payments}</td>
                      <td>{fmtAmount(g.collected, data.summary.currency)}</td>
                      <td>{fmtAmount(g.paidOut, data.summary.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
