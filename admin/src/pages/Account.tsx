import { useState, type FormEvent } from 'react';
import { useSession } from '../api';
import { updateMe } from '../api';
import { ErrorBanner, Field, Card } from '../components';

export default function AccountPage() {
  const session = useSession();
  const user = session!.user;

  // Email form state
  const [email, setEmail] = useState(user.email ?? '');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailError, setEmailError] = useState<unknown>(null);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<unknown>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const submitEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailLoading(true);
    setEmailError(null);
    setEmailSuccess(null);
    try {
      const value = email.trim() === '' ? null : email.trim();
      await updateMe({ currentPassword: emailCurrentPassword, email: value });
      setEmailSuccess('Adresse e-mail mise à jour.');
      setEmailCurrentPassword('');
    } catch (err) {
      setEmailError(err);
    } finally {
      setEmailLoading(false);
    }
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (newPassword !== confirmPassword) {
      setPasswordError(new Error('Les deux mots de passe ne correspondent pas.'));
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError(new Error('Le mot de passe doit contenir au moins 8 caractères.'));
      return;
    }
    setPasswordLoading(true);
    try {
      await updateMe({ currentPassword, newPassword });
      setPasswordSuccess('Mot de passe mis à jour.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err);
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Mon compte</h1>
          <p className="muted">Modifie ton adresse e-mail et ton mot de passe de connexion au back-office.</p>
        </div>
      </header>

      <div className="account-grid">
        <Card title="Informations du compte">
          <dl className="kv">
            <div className="kv-row">
              <dt>Nom</dt>
              <dd>{[user.firstName, user.lastName].filter(Boolean).join(' ') || '—'}</dd>
            </div>
            <div className="kv-row">
              <dt>Téléphone</dt>
              <dd className="mono">{user.phone}</dd>
            </div>
            <div className="kv-row">
              <dt>E-mail</dt>
              <dd>{user.email ?? '—'}</dd>
            </div>
            <div className="kv-row">
              <dt>Rôle</dt>
              <dd>{user.role}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Modifier l'adresse e-mail">
          <ErrorBanner error={emailError} />
          {emailSuccess && <div className="banner banner-info">{emailSuccess}</div>}
          <form onSubmit={submitEmail} className="form">
            <Field label="Nouvelle adresse e-mail">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@exemple.com"
                autoComplete="email"
              />
            </Field>
            <p className="hint">Laisse le champ vide pour supprimer l'adresse e-mail.</p>
            <Field label="Mot de passe actuel">
              <input
                type="password"
                value={emailCurrentPassword}
                onChange={(e) => setEmailCurrentPassword(e.target.value)}
                placeholder="Mot de passe actuel"
                autoComplete="current-password"
                required
              />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={emailLoading}>
              {emailLoading ? 'Enregistrement…' : "Mettre à jour l'e-mail"}
            </button>
          </form>
        </Card>

        <Card title="Modifier le mot de passe">
          <ErrorBanner error={passwordError} />
          {passwordSuccess && <div className="banner banner-info">{passwordSuccess}</div>}
          <form onSubmit={submitPassword} className="form">
            <Field label="Mot de passe actuel">
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Mot de passe actuel"
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="Nouveau mot de passe">
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Au moins 8 caractères"
                autoComplete="new-password"
                required
                minLength={8}
              />
            </Field>
            <Field label="Confirmer le nouveau mot de passe">
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Répète le nouveau mot de passe"
                autoComplete="new-password"
                required
                minLength={8}
              />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={passwordLoading}>
              {passwordLoading ? 'Enregistrement…' : 'Mettre à jour le mot de passe'}
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
