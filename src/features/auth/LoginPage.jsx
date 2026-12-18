import { useState } from 'react';
import { ArrowRight, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { Button, ErrorState } from '../../components/ui';

export function LoginPage() {
  const { user, loading, signIn, setupError, error, clearError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (!loading && user) {
    return <Navigate replace to="/today" />;
  }

  async function handleSignIn(event) {
    event.preventDefault();
    setSigningIn(true);
    setSignInError('');
    clearError();
    try {
      await signIn(email, password);
    } catch (authError) {
      setSignInError(authError.message);
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-card__brand">
          <span className="brand__mark brand__mark--large"><Sparkles size={22} /></span>
          <div>
            <span className="eyebrow">YOUR DAY, IN BALANCE</span>
            <h1>myorbit</h1>
          </div>
        </div>
        <h2>Make room for what matters.</h2>
        <p className="login-card__intro">
          Bring your habits and finances together in one calm, private space.
        </p>
        <div className="login-card__assurance">
          <ShieldCheck size={18} />
          <span>Private by design. Only your configured account can sign in.</span>
        </div>
        {setupError ? (
          <ErrorState message={setupError} title="Finish Firebase setup" />
        ) : (
          <form className="login-form" onSubmit={handleSignIn}>
            <label className="field" htmlFor="login-email">
              <span className="field__label">Email address</span>
              <input
                autoComplete="username"
                className="input"
                id="login-email"
                onChange={(event) => setEmail(event.target.value)}
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field" htmlFor="login-password">
              <span className="field__label">Password</span>
              <input
                autoComplete="current-password"
                className="input"
                id="login-password"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <Button className="login-card__button" disabled={signingIn} type="submit">
              {signingIn ? 'Signing in…' : 'Sign in with email'}
              {!signingIn && <ArrowRight size={17} />}
            </Button>
          </form>
        )}
        {(error || signInError) && (
          <p className="inline-error" role="alert">{signInError || error}</p>
        )}
        <p className="login-card__footnote">
          <LockKeyhole aria-hidden="true" size={12} />
          Sign-in is limited to the configured owner email. Accounts are created in Firebase Console.
        </p>
      </section>
    </main>
  );
}
