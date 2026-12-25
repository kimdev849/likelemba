import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { logout, useSession, verifySession } from './api';
import LoginPage from './pages/Login';
import OverviewPage from './pages/Overview';
import StatsPage from './pages/Stats';
import { UserDetailPage, UsersPage } from './pages/Users';
import { GroupDetailPage, GroupsPage } from './pages/Groups';
import { PaymentDetailPage, PaymentsPage, PayoutDetailPage, PayoutsPage } from './pages/Payments';
import { AuditLogsPage, WebhooksPage } from './pages/Operations';
import { ComplaintDetailPage, ComplaintsPage } from './pages/Complaints';
import AccountPage from './pages/Account';

type IconName =
  | 'overview'
  | 'stats'
  | 'users'
  | 'groups'
  | 'payments'
  | 'payouts'
  | 'webhooks'
  | 'complaints'
  | 'audit';

const ICONS: Record<IconName, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
    </>
  ),
  stats: (
    <>
      <path d="M3 20.5h18" />
      <rect x="5" y="11" width="3.2" height="6.5" rx="1.2" />
      <rect x="10.4" y="5.5" width="3.2" height="12" rx="1.2" />
      <rect x="15.8" y="8.5" width="3.2" height="9" rx="1.2" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.3" />
      <path d="M2.8 19.5c0-3.1 2.7-5.2 6.2-5.2s6.2 2.1 6.2 5.2" />
      <path d="M16 5.2a3.3 3.3 0 0 1 0 5.7" />
      <path d="M18 14.6c2.1.6 3.3 2.1 3.3 4.9" />
    </>
  ),
  groups: (
    <>
      <circle cx="7.2" cy="8" r="2.7" />
      <circle cx="16.8" cy="8" r="2.7" />
      <path d="M2.4 19.2c0-2.6 2.1-4.4 4.8-4.4s4.8 1.8 4.8 4.4" />
      <path d="M12 19.2c0-2.6 2.1-4.4 4.8-4.4s4.8 1.8 4.8 4.4" />
    </>
  ),
  payments: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="3" />
      <path d="M2.5 9.5h19" />
      <path d="M6.5 15h4" />
    </>
  ),
  payouts: (
    <>
      <path d="M12 4v12" />
      <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
      <path d="M4 20.5h16" />
    </>
  ),
  webhooks: (
    <>
      <path d="M13 2.5 4.5 14h6.5l-1 7.5L19.5 10H13l1-7.5Z" />
    </>
  ),
  complaints: (
    <>
      <path d="M20 14.5a2.5 2.5 0 0 1-2.5 2.5H9.5L4 21V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5z" />
      <path d="M8.5 9h7" />
      <path d="M8.5 12.5h4.5" />
    </>
  ),
  audit: (
    <>
      <path d="M12 2.8 4.5 5.8v6c0 4.4 3.2 7.8 7.5 9.4 4.3-1.6 7.5-5 7.5-9.4v-6z" />
      <path d="m9 12 2.2 2.2 4.3-4.4" />
    </>
  ),
};

function NavIcon({ name }: { name: IconName }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const NAV: Array<{ to: string; label: string; end?: boolean; icon: IconName }> = [
  { to: '/', label: 'Vue d’ensemble', end: true, icon: 'overview' },
  { to: '/stats', label: 'Statistiques', icon: 'stats' },
  { to: '/users', label: 'Utilisateurs', icon: 'users' },
  { to: '/groups', label: 'Groupes', icon: 'groups' },
  { to: '/payments', label: 'Paiements', icon: 'payments' },
  { to: '/payouts', label: 'Versements', icon: 'payouts' },
  { to: '/webhooks', label: 'Webhooks', icon: 'webhooks' },
  { to: '/complaints', label: 'Réclamations', icon: 'complaints' },
  { to: '/audit', label: 'Journal d’audit', icon: 'audit' },
];

function initials(firstName: string | null, lastName: string | null): string {
  const parts = [firstName, lastName].filter(Boolean) as string[];
  if (parts.length === 0) return 'A';
  return parts
    .map((p) => p.trim().charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function Layout() {
  const session = useSession();
  const navigate = useNavigate();
  const user = session!.user;
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'Administrateur';

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img className="brand-logo" src="/logo.png" alt="Logo LIKELEMBA+" width={40} height={40} />
          <div className="sidebar-brand-text">
            <strong>LIKELEMBA+</strong>
            <span>Administration</span>
          </div>
        </div>
        <nav className="nav" aria-label="Navigation principale">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              <NavIcon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-chip">
            <span className="user-avatar" aria-hidden="true">
              {initials(user.firstName, user.lastName)}
            </span>
            <span className="user-meta">
              <span className="user-name">{displayName}</span>
              <span className="mono">{user.phone}</span>
            </span>
          </div>
          <NavLink to="/account" className="btn btn-small btn-ghost account-link">
            Mon compte
          </NavLink>
          <button type="button" className="btn btn-small btn-ghost" onClick={signOut}>
            Déconnexion
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="main-inner">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function Protected() {
  const session = useSession();
  if (!session) return <Navigate to="/login" replace />;
  if (session.user.role !== 'ADMIN' || session.user.status !== 'ACTIVE') return <Navigate to="/login" replace />;
  return <Layout />;
}

function Root() {
  const session = useSession();
  const [checking, setChecking] = useState(Boolean(session));
  const [valid, setValid] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!session) {
      setChecking(false);
      setValid(false);
      return;
    }
    setChecking(true);
    verifySession().then((user) => {
      if (cancelled) return;
      setValid(Boolean(user && user.role === 'ADMIN'));
      setChecking(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (checking) {
    return (
      <div className="splash">
        <img className="brand-logo" src="/logo.png" alt="Logo LIKELEMBA+" width={56} height={56} />
        <div className="loading">Vérification de la session…</div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={session && valid ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route element={<Protected />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/users/:userId" element={<UserDetailPage />} />
          <Route path="/groups" element={<GroupsPage />} />
          <Route path="/groups/:groupId" element={<GroupDetailPage />} />
          <Route path="/payments" element={<PaymentsPage />} />
          <Route path="/payments/:paymentId" element={<PaymentDetailPage />} />
          <Route path="/payouts" element={<PayoutsPage />} />
          <Route path="/payouts/:payoutId" element={<PayoutDetailPage />} />
          <Route path="/webhooks" element={<WebhooksPage />} />
          <Route path="/complaints" element={<ComplaintsPage />} />
          <Route path="/complaints/:complaintId" element={<ComplaintDetailPage />} />
          <Route path="/audit" element={<AuditLogsPage />} />
          <Route path="/account" element={<AccountPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default function App() {
  return <Root />;
}
