import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Role } from '../../types/domain';
import { canScanAttendance, isProfileComplete } from '../../utils/permissions';
import { LoadingScreen } from './LoadingScreen';

interface ProtectedRouteProps {
  allowedRoles?: Role[];
  requireClubOrganizer?: boolean;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  requireClubOrganizer,
}) => {
  const { user, loading, explicitLogout } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen fullPage />;
  }

  if (!user) {
    // Preserve intended destination on unauthenticated deep-links, not after explicit logout.
    return (
      <Navigate
        to="/login"
        replace
        state={explicitLogout ? undefined : { from: location.pathname + location.search }}
      />
    );
  }

  if (!isProfileComplete(user) && !location.pathname.startsWith('/complete-profile')) {
    return <Navigate to="/complete-profile" replace />;
  }

  // `postLoginRedirect` marks a bounce from PublicOnlyRoute; if that stale target
  // belongs to a prior user's role on a shared device, fall back to this user's dashboard.
  const isPostLoginRedirect = Boolean(
    (location.state as { postLoginRedirect?: boolean } | null)?.postLoginRedirect
  );

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={isPostLoginRedirect ? '/dashboard' : '/unauthorized'} replace />;
  }

  if (requireClubOrganizer && !canScanAttendance(user)) {
    return <Navigate to={isPostLoginRedirect ? '/dashboard' : '/unauthorized'} replace />;
  }

  return <Outlet />;
};
