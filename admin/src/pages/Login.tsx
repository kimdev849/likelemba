import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, logout, setSession, type AdminUser } from '../api';
import { ErrorBanner, Field } from '../components';

type AuthResponse = {
  data: { accessToken: string; refreshToken: string; user: AdminUser };
};

export default function LoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const acceptSession = async (data: AuthResponse['data']) => {
    const { accessToken, refreshToken, user } = data;
    if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
      setSession({ accessToken, refreshToken, user });
      await logout();
      setError(
        new Error(
          user.role !== 'ADMIN'
            ? "Ce compte n'est pas administrateur. L'accès au back-office est refusé."
            : "Ce compte n'est pas actif. L'accès au back-office est refusé.",
        ),
      );
      return;
    }
    setSession({ accessToken, refreshToken, user });
    navigate('/', { replace: true });
  };

  const login = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api<AuthResponse>('/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password },
        auth: false,
      });
      await acceptSession(res.data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <aside className="login-hero">
          <div className="login-hero-brand">
            <img className="brand-logo" src="/logo.png" alt="Logo LIKELEMBA+" width={48} height={48} />
            <div>
              <strong>LIKELEMBA+</strong>
              <span>Administration</span>
            </div>
          </div>
          <div className="login-hero-copy">
            <h2>Pilote la tontine, en toute clarté.</h2>
            <p>Un espace unique pour suivre les membres, les groupes, les paiements et les versements de la plateforme.</p>
          </div>
          <ul className="login-hero-list">
            {['Utilisateurs et groupes en temps réel', 'Paiements et versements suivis', 'Statistiques et journal d’audit'].map((item) => (
              <li key={item}>
                <span className="dot-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </span>
                {item}
              </li>
            ))}
          </ul>
        </aside>

        <div className="login-card">
          <div className="login-head">
            <h1>Connexion</h1>
            <p>Accède au back-office LIKELEMBA+.</p>
          </div>

          <ErrorBanner error={error} />

          <form onSubmit={login} className="form">
            <p className="hint">
              Connecte-toi avec ton numéro de téléphone ou ton e-mail, et ton mot de passe. Aucun code SMS n'est demandé.
            </p>
            <Field label="Numéro de téléphone ou e-mail">
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="+242 06 123 45 67 ou admin@exemple.com"
                autoComplete="username"
                required
                minLength={3}
              />
            </Field>
            <Field label="Mot de passe">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ton mot de passe"
                autoComplete="current-password"
                required
              />
            </Field>
            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? 'Connexion…' : 'Se connecter'}
            </button>
          </form>

          <p className="login-foot">Accès réservé aux administrateurs LIKELEMBA+.</p>
        </div>
      </div>
    </div>
  );
}
