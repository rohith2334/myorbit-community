import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useMemo, useState } from 'react';
import { AuthContext } from '../hooks/useAuth';
import {
  auth,
  firebaseConfigError,
  owner,
} from '../lib/firebase';
import { signInWithEmail, signOutUser } from '../services/authService';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(auth));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!auth) {
      return undefined;
    }

    return onAuthStateChanged(
      auth,
      async (nextUser) => {
        const isOwner = owner.matches(nextUser);
        if (nextUser && !isOwner) {
          const unauthorizedMessage =
            'This email address is not authorized to use myorbit.';
          setUser(null);
          setLoading(false);
          setError(unauthorizedMessage);
          try {
            await signOutUser();
            setError(unauthorizedMessage);
          } catch (signOutError) {
            setError(
              `This account is not authorized. Sign-out failed: ${signOutError.message}`,
            );
          }
          return;
        }

        setUser(nextUser);
        setError('');
        setLoading(false);
      },
      (authError) => {
        setError(`Could not restore your sign-in session: ${authError.message}`);
        setLoading(false);
      },
    );
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      error,
      setupError: firebaseConfigError || owner.error,
      signIn: signInWithEmail,
      signOut: signOutUser,
      clearError: () => setError(''),
    }),
    [user, loading, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
