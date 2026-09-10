import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CircularProgress, Box } from '@mui/material';

interface ProtectedRouteProps {
  allowedRoles?: ('STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN')[];
  requireClubOrganizer?: boolean;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, requireClubOrganizer }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <Box
        display="flex"
        justifyContent="center"
        alignItems="center"
        minHeight="100vh"
        bgcolor="background.default"
      >
        <CircularProgress color="primary" size={50} />
      </Box>
    );
  }

  if (!user) {
    // Preserve where the visitor was headed so a successful login can send them back
    // there instead of always landing on the role's default dashboard.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  const isProfileIncomplete =
    (user.role === 'STUDENT' && (!user.rollNumber || !user.department)) ||
    ((user.role === 'FACULTY' || user.role === 'HOD') && !user.department);

  if (isProfileIncomplete && !window.location.pathname.startsWith('/complete-profile')) {
    return <Navigate to="/complete-profile" replace />;
  }

  // Set by PublicOnlyRoute when this location was a login-time bounce-back target
  // rather than something the visitor deliberately navigated to — see its comment.
  // That target can belong to whoever was signed in *before* this one (a shared
  // device, a quick account switch), so a role mismatch here falls back to this
  // person's own dashboard instead of an alarming "Access Denied" right after they
  // just successfully signed in. A deliberate visit to a restricted page (no marker)
  // still gets the real /unauthorized page.
  const isPostLoginRedirect = Boolean((location.state as { postLoginRedirect?: boolean } | null)?.postLoginRedirect);

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={isPostLoginRedirect ? '/dashboard' : '/unauthorized'} replace />;
  }

  if (requireClubOrganizer) {
    const isClubOrganizer = user.clubMembers && user.clubMembers.length > 0;
    const isPrivileged = ['ADMIN', 'FACULTY', 'HOD'].includes(user.role);
    if (!isPrivileged && !(user.role === 'STUDENT' && isClubOrganizer)) {
      return <Navigate to={isPostLoginRedirect ? '/dashboard' : '/unauthorized'} replace />;
    }
  }

  return <Outlet />;
};
