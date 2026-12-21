import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, logout, setSession, type AdminUser } from '../api';
import { ErrorBanner, Field, InfoBanner } from '../components';

export default function LoginPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [expiresIn, setExpiresIn] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const sendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ data: { phone: string; expiresInSeconds: number; devCode?: string } }>('/auth/send-otp', {
        method: 'POST',
        body: { phone },
        auth: false,
      });
      setPhone(res.data.phone);
      setDevCode(res.data.devCode ?? null);
      setExpiresIn(res.data.expiresInSeconds ?? null);
      setStep('code');
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api<{
        data: { accessToken: string; refreshToken: string; user: AdminUser };
      }>('/auth/verify-otp', {
        method: 'POST',
        body: { phone, code },
        auth: false,
      });
      const { accessToken, refreshToken, user } = res.data;
      if (user.role !== 'ADMIN') {
        setSession({ accessToken, refreshToken, user });
        await logout();
        setError(new Error("Ce compte n'est pas administrateur. L'accès au back-office est refusé."));
        return;
      }
      setSession({ accessToken, refreshToken, user });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand">
          <span className="brand-mark">L+</span>
          <div>
            <h1>LIKELEMBA+</h1>
            <p>Back-office administration</p>
          </div>
        </div>

        <ErrorBanner error={error} />

        {step === 'phone' ? (
          <form onSubmit={sendOtp} className="form">
            <p className="hint">
              Connecte-toi avec le numéro de téléphone d'un compte administrateur. Un code à 6 chiffres te sera envoyé.
            </p>
            <Field label="Numéro de téléphone">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+242 06 123 45 67"
                autoComplete="tel"
                required
                minLength={6}
              />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Envoi…' : 'Recevoir le code'}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyOtp} className="form">
            <p className="hint">
              Code envoyé au <strong>{phone}</strong>
              {expiresIn ? ` (valable ${Math.round(expiresIn / 60)} min)` : ''}.
            </p>
            {devCode && <InfoBanner>Mode développement : ton code est {devCode}</InfoBanner>}
            <Field label="Code de vérification">
              <input
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
              />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={loading || code.length !== 6}>
              {loading ? 'Vérification…' : 'Se connecter'}
            </button>
            <button
              type="button"
              className="btn btn-link"
              onClick={() => {
                setStep('phone');
                setCode('');
                setError(null);
              }}
            >
              Changer de numéro
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
