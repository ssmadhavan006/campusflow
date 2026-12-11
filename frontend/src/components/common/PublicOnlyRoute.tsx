import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingScreen } from './LoadingScreen';

/**
 * Sole owner of post-login/register redirects away from auth pages. Having both
 * auth form callbacks and this guard call navigate() races on `user` updates.
 */
export const PublicOnlyRoute: React.FC = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen fullPage />;
  }

  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return (
      <Navigate
        to={from || '/dashboard'}
        replace
        state={from ? { postLoginRedirect: true } : undefined}
      />
    );
  }

  return <Outlet />;
};
