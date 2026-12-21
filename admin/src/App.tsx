import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { logout, useSession, verifySession } from './api';
import LoginPage from './pages/Login';
import OverviewPage from './pages/Overview';
import { UserDetailPage, UsersPage } from './pages/Users';
import { GroupDetailPage, GroupsPage } from './pages/Groups';
import { PaymentDetailPage, PaymentsPage, PayoutDetailPage, PayoutsPage } from './pages/Payments';
import { AuditLogsPage, WebhooksPage } from './pages/Operations';
import { ComplaintDetailPage, ComplaintsPage } from './pages/Complaints';

const NAV = [
  { to: '/', label: 'Vue d’ensemble', end: true },
  { to: '/users', label: 'Utilisateurs' },
  { to: '/groups', label: 'Groupes' },
  { to: '/payments', label: 'Paiements' },
  { to: '/payouts', label: 'Versements' },
  { to: '/webhooks', label: 'Webhooks' },
  { to: '/complaints', label: 'Réclamations' },
  { to: '/audit', label: 'Journal d’audit' },
];

function Layout() {
  const session = useSession();
  const navigate = useNavigate();
  const user = session!.user;

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand small">
          <span className="brand-mark">L+</span>
          <div>
            <strong>LIKELEMBA+</strong>
            <div className="muted small">Administration</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="small">
            {[user.firstName, user.lastName].filter(Boolean).join(' ') || 'Administrateur'}
            <div className="muted mono">{user.phone}</div>
          </div>
          <button type="button" className="btn btn-small" onClick={signOut}>
            Déconnexion
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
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
    return <div className="loading full">Vérification de la session…</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={session && valid ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route element={<Protected />}>
          <Route path="/" element={<OverviewPage />} />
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
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default function App() {
  return <Root />;
}
