import { Navigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getRoleDashboardPath } from '../../services/authService';
import ProtectedRoute from './ProtectedRoute';

/**
 * Enforces role-level route access on top of ProtectedRoute.
 * Redirects authenticated users with a different role to their own dashboard.
 */
export function RoleBasedRoute({ allowedRoles = [], children }) {
  return (
    <ProtectedRoute>
      <RoleGate allowedRoles={allowedRoles}>{children}</RoleGate>
    </ProtectedRoute>
  );
}

function RoleGate({ allowedRoles, children }) {
  const { user } = useAuth();
  const normalizedAllowed = allowedRoles.map((role) => String(role).toUpperCase());
  const currentRole = String(user?.role || '').toUpperCase();

  if (!normalizedAllowed.includes(currentRole)) {
    return <Navigate to={getRoleDashboardPath(currentRole)} replace />;
  }

  return children;
}

export default RoleBasedRoute;
