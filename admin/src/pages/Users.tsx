import { useState, type FormEvent } from 'react';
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
import { fmtAmount, fmtDateTime, fullName } from '../utils';

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');

  const query = buildQuery({ page, limit: 20, search: applied, status, role });
  const { data, meta, error, loading } = useApi<any>(`/admin/users${query}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(search.trim());
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Utilisateurs</h1>
          <p className="sub">Comptes inscrits sur la plateforme.</p>
        </div>
      </div>

      <Card>
        <FilterBar>
          <form onSubmit={submit} className="filter-form">
            <input
              type="search"
              placeholder="Téléphone ou nom…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les statuts</option>
              <option value="ACTIVE">Actif</option>
              <option value="SUSPENDED">Suspendu</option>
              <option value="DELETED">Supprimé</option>
            </select>
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tous les rôles</option>
              <option value="MEMBER">Membre</option>
              <option value="ADMIN">Administrateur</option>
            </select>
            <button type="submit" className="btn btn-primary">
              Filtrer
            </button>
          </form>
        </FilterBar>

        <ErrorBanner error={error} />
        {loading && !data ? (
          <Loading />
        ) : !data || data.users.length === 0 ? (
          <Empty>Aucun utilisateur trouvé.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Nom</th>
                <th>Téléphone</th>
                <th>Rôle</th>
                <th>Statut</th>
                <th>Groupes</th>
                <th>Paiements</th>
                <th>Versements</th>
                <th>Inscription</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((u: any) => (
                <tr key={u.id}>
                  <td>
                    <Link to={`/users/${u.id}`} className="link">
                      {fullName(u.firstName, u.lastName, 'Profil incomplet')}
                    </Link>
                  </td>
                  <td className="mono">{u.phone}</td>
                  <td>{u.role === 'ADMIN' ? <span className="badge badge-info">Admin</span> : 'Membre'}</td>
                  <td>
                    <Badge value={u.status} />
                  </td>
                  <td>{u.groupsCount}</td>
                  <td>{u.paymentsCount}</td>
                  <td>{u.payoutsCount}</td>
                  <td>{fmtDateTime(u.createdAt)}</td>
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

export function UserDetailPage() {
  const { userId } = useParams();
  const { data, error, loading, reload } = useApi<any>(userId ? `/admin/users/${userId}` : null);
  const [newStatus, setNewStatus] = useState('');
  const [newRole, setNewRole] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setMessage(null);
    try {
      const body: Record<string, string> = {};
      if (newStatus) body.status = newStatus;
      if (newRole) body.role = newRole;
      if (reason.trim()) body.reason = reason.trim();
      await api(`/admin/users/${userId}`, { method: 'PATCH', body });
      setMessage('Modification enregistrée.');
      setNewStatus('');
      setNewRole('');
      setReason('');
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
  const u = data.user;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/users" className="link back">
            ← Utilisateurs
          </Link>
          <h1>{fullName(u.firstName, u.lastName, 'Profil incomplet')}</h1>
          <p className="sub mono">{u.phone}</p>
        </div>
        <div className="row gap">
          <Badge value={u.status} />
          {u.role === 'ADMIN' && <span className="badge badge-info">Administrateur</span>}
        </div>
      </div>

      <div className="grid-2">
        <Card title="Informations">
          <Kv
            items={[
              { k: 'Identifiant', v: <span className="mono">{u.id}</span> },
              { k: 'Téléphone', v: <span className="mono">{u.phone}</span> },
              { k: 'Téléphone vérifié', v: u.phoneVerified ? 'Oui' : 'Non' },
              { k: 'Rôle', v: u.role === 'ADMIN' ? 'Administrateur' : 'Membre' },
              { k: 'Statut', v: <Badge value={u.status} /> },
              { k: 'Pays', v: u.countryCode },
              { k: 'Inscription', v: fmtDateTime(u.createdAt) },
              { k: 'Mise à jour', v: fmtDateTime(u.updatedAt) },
            ]}
          />
        </Card>

        <Card title="Modifier le compte">
          <form onSubmit={save} className="form">
            <ErrorBanner error={saveError} />
            {message && <InfoBanner>{message}</InfoBanner>}
            <div className="form-row">
              <Field label="Statut">
                <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                  <option value="">Ne pas changer</option>
                  <option value="ACTIVE">Actif</option>
                  <option value="SUSPENDED">Suspendu</option>
                </select>
              </Field>
              <Field label="Rôle">
                <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                  <option value="">Ne pas changer</option>
                  <option value="MEMBER">Membre</option>
                  <option value="ADMIN">Administrateur</option>
                </select>
              </Field>
            </div>
            <Field label="Motif (journalisé)">
              <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : demande de l'utilisateur" />
            </Field>
            <p className="hint">
              La suspension révoque toutes les sessions du compte. Tu ne peux pas modifier ton propre compte ni retirer le dernier
              administrateur actif.
            </p>
            <button type="submit" className="btn btn-primary" disabled={saving || (!newStatus && !newRole)}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </form>
        </Card>
      </div>

      <Card title={`Groupes (${data.groups.length})`}>
        {data.groups.length === 0 ? (
          <Empty>Aucun groupe.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Groupe</th>
                <th>Rôle dans le groupe</th>
                <th>Statut du groupe</th>
                <th>Statut d'adhésion</th>
                <th>Adhésion</th>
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
                  <td>{g.memberRole === 'OWNER' ? 'Responsable' : 'Membre'}</td>
                  <td>
                    <Badge value={g.status} />
                  </td>
                  <td>
                    <Badge value={g.memberStatus} />
                  </td>
                  <td>{fmtDateTime(g.joinedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid-2">
        <Card title="Moyens de paiement">
          {data.paymentMethods.length === 0 ? (
            <Empty>Aucun moyen de paiement.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Opérateur</th>
                  <th>Numéro masqué</th>
                  <th>Vérifié</th>
                  <th>Par défaut</th>
                </tr>
              </thead>
              <tbody>
                {data.paymentMethods.map((m: any) => (
                  <tr key={m.id}>
                    <td>
                      <Badge value={m.operator} />
                    </td>
                    <td className="mono">{m.phoneMasked}</td>
                    <td>{m.verified ? 'Oui' : 'Non'}</td>
                    <td>{m.isDefault ? 'Oui' : 'Non'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Dernières notifications">
          {data.notifications.length === 0 ? (
            <Empty>Aucune notification.</Empty>
          ) : (
            <ul className="list">
              {data.notifications.map((n: any) => (
                <li key={n.id}>
                  <div className="row between">
                    <strong>{n.title}</strong>
                    <span className="muted small">{fmtDateTime(n.createdAt)}</span>
                  </div>
                  <div className="small">{n.message}</div>
                  <div className="muted small">
                    {n.type} — {n.readAt ? 'lue' : 'non lue'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid-2">
        <Card title="Derniers paiements">
          {data.payments.length === 0 ? (
            <Empty>Aucun paiement.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Groupe</th>
                  <th>Montant</th>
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
                    <td>{p.groupName}</td>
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
          {data.payouts.length === 0 ? (
            <Empty>Aucun versement.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Référence</th>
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
        </Card>
      </div>
    </div>
  );
}
