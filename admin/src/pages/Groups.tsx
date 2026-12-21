import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Badge,
  Card,
  Empty,
  ErrorBanner,
  FilterBar,
  Kv,
  Loading,
  Pagination,
  buildQuery,
  useApi,
} from '../components';
import { fmtAmount, fmtDate, fmtDateTime, fullName, label } from '../utils';

export function GroupsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');

  const query = buildQuery({ page, limit: 20, search: applied, status });
  const { data, meta, error, loading } = useApi<any>(`/admin/groups${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Groupes</h1>
          <p className="sub">Groupes de cotisation et leur dernier cycle.</p>
        </div>
      </div>

      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <input type="search" placeholder="Nom du groupe ou du responsable…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              <option value="DRAFT">Brouillon</option>
              <option value="PENDING">En préparation</option>
              <option value="READY">Prêt</option>
              <option value="ACTIVE">Actif</option>
              <option value="SUSPENDED">Suspendu</option>
              <option value="COMPLETED">Terminé</option>
              <option value="ARCHIVED">Archivé</option>
            </select>
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>

        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.groups.length === 0 ? (
          <Empty>Aucun groupe trouvé.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Groupe</th>
                <th>Responsable</th>
                <th>Statut</th>
                <th>Membres</th>
                <th>Cycles</th>
                <th>Dernier cycle</th>
                <th>Part par tête</th>
                <th>Créé le</th>
              </tr>
            </thead>
            <tbody>
              {data.groups.map((g: any) => (
                <tr key={g.id}>
                  <td>
                    <Link to={`/groups/${g.id}`} className="link">
                      {g.name}
                    </Link>
                  </td>
                  <td>
                    {fullName(g.owner.firstName, g.owner.lastName, g.owner.phone)}
                    <div className="muted small mono">{g.owner.phone}</div>
                  </td>
                  <td>
                    <Badge value={g.status} />
                  </td>
                  <td>{g.membersCount}</td>
                  <td>{g.cyclesCount}</td>
                  <td>
                    {g.latestCycle ? (
                      <>
                        n°{g.latestCycle.cycleNumber} <Badge value={g.latestCycle.status} />
                        <div className="muted small">
                          {g.latestCycle.progress.paidTurns}/{g.latestCycle.progress.totalTurns} tours versés
                        </div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{g.latestCycle ? fmtAmount(g.latestCycle.amountPerHead, g.latestCycle.currency) : '—'}</td>
                  <td>{fmtDateTime(g.createdAt)}</td>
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

export function GroupDetailPage() {
  const { groupId } = useParams();
  const { data, error, loading, reload } = useApi<any>(groupId ? `/admin/groups/${groupId}` : null);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data) return <Empty />;
  const g = data.group;
  const cycles: any[] = data.cycles;
  const latest = data.latestCycle;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/groups" className="link back">
            ← Groupes
          </Link>
          <h1>{g.name}</h1>
          {g.description && <p className="sub">{g.description}</p>}
        </div>
        <div className="row gap">
          <Badge value={g.status} />
          <button type="button" className="btn" onClick={reload} disabled={loading}>
            {loading ? 'Actualisation…' : 'Actualiser'}
          </button>
        </div>
      </div>

      <div className="grid-2">
        <Card title="Informations">
          <Kv
            items={[
              { k: 'Identifiant', v: <span className="mono">{g.id}</span> },
              { k: 'Statut', v: <Badge value={g.status} /> },
              {
                k: 'Responsable',
                v: (
                  <>
                    {fullName(g.owner.firstName, g.owner.lastName, g.owner.phone)} — <span className="mono">{g.owner.phone}</span>
                  </>
                ),
              },
              { k: 'Membres', v: `${data.members.length}` },
              { k: 'Cycles', v: `${cycles.length}` },
              { k: 'Créé le', v: fmtDateTime(g.createdAt) },
              { k: 'Mis à jour', v: fmtDateTime(g.updatedAt) },
            ]}
          />
        </Card>

        <Card title="Cycles">
          {cycles.length === 0 ? (
            <Empty>Aucun cycle.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>N°</th>
                  <th>Statut</th>
                  <th>Part / tête</th>
                  <th>Têtes</th>
                  <th>Fréquence</th>
                  <th>Début</th>
                  <th>Fin</th>
                  <th>Progression</th>
                  <th>Attendu</th>
                  <th>Collecté</th>
                </tr>
              </thead>
              <tbody>
                {cycles.map((c: any) => (
                  <tr key={c.id}>
                    <td>{c.cycleNumber}</td>
                    <td>
                      <Badge value={c.status} />
                    </td>
                    <td>{fmtAmount(c.amountPerHead, c.currency)}</td>
                    <td>{c.totalHeads}</td>
                    <td>{label(c.frequency)}</td>
                    <td>{fmtDate(c.startDate)}</td>
                    <td>{fmtDate(c.endDate)}</td>
                    <td>
                      {c.progress.paidTurns}/{c.progress.totalTurns} ({c.progress.percent}%)
                    </td>
                    <td>{fmtAmount(c.expectedTotal, c.currency)}</td>
                    <td>{fmtAmount(c.confirmedTotal, c.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title={`Membres (${data.members.length})`}>
        {data.members.length === 0 ? (
          <Empty>Aucun membre.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Téléphone</th>
                <th>Rôle</th>
                <th>Statut d'adhésion</th>
                <th>Statut du compte</th>
                <th>Adhésion</th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((m: any) => (
                <tr key={m.id}>
                  <td>
                    <Link to={`/users/${m.userId}`} className="link">
                      {fullName(m.firstName, m.lastName, 'Profil incomplet')}
                    </Link>
                  </td>
                  <td className="mono">{m.phone}</td>
                  <td>{m.role === 'OWNER' ? 'Responsable' : 'Membre'}</td>
                  <td>
                    <Badge value={m.status} />
                  </td>
                  <td>
                    <Badge value={m.userStatus} />
                  </td>
                  <td>{fmtDateTime(m.joinedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {latest && (
        <div className="grid-2">
          <Card title="Tours du dernier cycle">
            {latest.turns.length === 0 ? (
              <Empty>Aucun tour.</Empty>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Tour</th>
                    <th>Bénéficiaire</th>
                    <th>Date prévue</th>
                    <th>Statut</th>
                    <th>Versement</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.turns.map((t: any) => (
                    <tr key={t.id}>
                      <td>{t.turnNumber}</td>
                      <td>{fullName(t.beneficiaryFirstName, t.beneficiaryLastName)}</td>
                      <td>{fmtDate(t.scheduledDate)}</td>
                      <td>
                        <Badge value={t.status} />
                      </td>
                      <td>
                        {t.payout ? (
                          <>
                            <Link to={`/payouts/${t.payout.id}`} className="link mono">
                              {t.payout.reference}
                            </Link>
                            <div className="muted small">
                              {fmtAmount(t.payout.amount)} — {label(t.payout.status)}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card title={`Têtes du dernier cycle (${latest.heads.length})`}>
            {latest.heads.length === 0 ? (
              <Empty>Aucune tête.</Empty>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Titulaire</th>
                    <th>Tête n°</th>
                    <th>Tour</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.heads.map((h: any) => (
                    <tr key={h.id}>
                      <td>{h.userName}</td>
                      <td>{h.headNumber}</td>
                      <td>{h.turnNumber ?? '—'}</td>
                      <td>
                        <Badge value={h.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      <Card title={`Événements du groupe (${data.events.length})`}>
        {data.events.length === 0 ? (
          <Empty>Aucun événement.</Empty>
        ) : (
          <ul className="timeline">
            {data.events.map((e: any) => (
              <li key={e.id}>
                <span className="dot" />
                <div>
                  <div className="row between">
                    <strong>{e.message}</strong>
                    <span className="muted small">{fmtDateTime(e.createdAt)}</span>
                  </div>
                  <div className="muted small">
                    {e.type}
                    {e.actorFirstName ? ` — ${e.actorFirstName}` : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
