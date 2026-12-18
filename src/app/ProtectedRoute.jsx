import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { LoadingSkeleton } from '../components/ui';

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="auth-loading">
        <LoadingSkeleton lines={4} />
      </main>
    );
  }

  return user ? children : <Navigate replace to="/login" />;
}
