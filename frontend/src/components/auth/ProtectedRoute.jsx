import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import Card from '../ui/Card';

/**
 * Blocks unauthenticated users from private routes while session restoration completes.
 */
export function ProtectedRoute({ children }) {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div
        style={{
          minHeight: '50vh',
          display: 'grid',
          placeItems: 'center',
          padding: '2rem 1rem',
        }}
      >
        <Card padding="default">
          <p style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>
            Verifying your CTMS session...
          </p>
        </Card>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}

export default ProtectedRoute;
