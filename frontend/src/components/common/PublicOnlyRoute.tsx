import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CircularProgress, Box } from '@mui/material';

/**
 * Guards routes that only make sense for a signed-out visitor (sign in, create account).
 * Without this, an already-authenticated user who navigates to /login or /register sees
 * the auth form again instead of being sent to their dashboard — confusing, and
 * inconsistent with the landing page, which already adapts its CTAs for a logged-in visitor.
 *
 * This is the ONLY place that redirects away from /login or /register on successful
 * auth — Login/Register themselves never call navigate() after login(). Having two
 * places react to the same `user` context update (this guard's render, plus an
 * imperative navigate() elsewhere) raced against each other and could land on the wrong
 * route (observed: an occasional bounce to /unauthorized right after a successful
 * login). A profile that still needs completing is caught by ProtectedRoute the moment
 * this redirect lands there, so that case needs no special handling here either.
 *
 * The `from` location.state comes from ProtectedRoute bouncing an earlier, unauthenticated
 * visit here — but it can just as easily belong to a *different* person than the one who
 * just typed credentials into this exact page (a shared gate-scanner device, or one
 * person logging out and someone else logging in right after). `postLoginRedirect: true`
 * tags this specific redirect so ProtectedRoute can tell "arrived via a login bounce" apart
 * from "deliberately typed/clicked a link to a page I'm not allowed on" — the former
 * should quietly fall back to this person's own dashboard if it turns out `from` isn't
 * actually theirs to see, not greet them with "Access Denied" the moment they sign in.
 */
export const PublicOnlyRoute: React.FC = () => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh" bgcolor="background.default">
        <CircularProgress color="primary" size={50} />
      </Box>
    );
  }

  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from || '/dashboard'} replace state={from ? { postLoginRedirect: true } : undefined} />;
  }

  return <Outlet />;
};
