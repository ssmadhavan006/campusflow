import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { ThemeModeProvider } from './context/ThemeModeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { PublicOnlyRoute } from './components/common/PublicOnlyRoute';
import { Layout } from './components/common/Layout';
import { LoadingScreen } from './components/common/LoadingScreen';
import { getDefaultDashboardPath, ROLE_GROUPS } from './utils/permissions';

import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { ResetPassword } from './pages/auth/ResetPassword';
import { Unauthorized } from './pages/Unauthorized';
import { NotFound } from './pages/NotFound';
import { LandingPage } from './pages/LandingPage';

/**
 * Route-level code splitting so students browsing events do not download the
 * camera/QR scanner or dashboard charting bundles.
 */
const CompleteProfile = lazy(() => import('./pages/auth/CompleteProfile').then((m) => ({ default: m.CompleteProfile })));
const EventsList = lazy(() => import('./pages/EventsList').then((m) => ({ default: m.EventsList })));
const EventDetail = lazy(() => import('./pages/EventDetail').then((m) => ({ default: m.EventDetail })));
const Profile = lazy(() => import('./pages/Profile').then((m) => ({ default: m.Profile })));
const Clubs = lazy(() => import('./pages/Clubs').then((m) => ({ default: m.Clubs })));
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard').then((m) => ({ default: m.StudentDashboard })));
const StudentRegistrations = lazy(() => import('./pages/student/StudentRegistrations').then((m) => ({ default: m.StudentRegistrations })));
const StudentODs = lazy(() => import('./pages/student/StudentODs').then((m) => ({ default: m.StudentODs })));
const OrganizerDashboard = lazy(() => import('./pages/organizer/OrganizerDashboard').then((m) => ({ default: m.OrganizerDashboard })));
const EventWorkspace = lazy(() => import('./pages/organizer/EventWorkspace').then((m) => ({ default: m.EventWorkspace })));
const CreateEvent = lazy(() => import('./pages/organizer/CreateEvent').then((m) => ({ default: m.CreateEvent })));
const EditEvent = lazy(() => import('./pages/organizer/EditEvent').then((m) => ({ default: m.EditEvent })));
const VolunteerScanner = lazy(() => import('./pages/volunteer/VolunteerScanner').then((m) => ({ default: m.VolunteerScanner })));
const FacultyDashboard = lazy(() => import('./pages/faculty/FacultyDashboard').then((m) => ({ default: m.FacultyDashboard })));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const VerifyOD = lazy(() => import('./pages/VerifyOD').then((m) => ({ default: m.VerifyOD })));

const RoleRedirect = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDefaultDashboardPath(user.role)} replace />;
};

function App() {
  return (
    <ThemeModeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<LoadingScreen size={28} />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route element={<PublicOnlyRoute />}>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
              </Route>
              <Route path="/unauthorized" element={<Unauthorized />} />
              {/* Public: a professor verifying a printed OD letter is not a user. */}
              <Route path="/verify/:verificationId" element={<VerifyOD />} />

              <Route element={<ProtectedRoute />}>
                <Route path="/dashboard" element={<RoleRedirect />} />
                <Route path="/complete-profile" element={<CompleteProfile />} />

                <Route element={<Layout><Outlet /></Layout>}>
                  <Route path="/events" element={<EventsList />} />
                  <Route path="/events/:id" element={<EventDetail />} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/clubs" element={<Clubs />} />

                  <Route element={<ProtectedRoute allowedRoles={ROLE_GROUPS.studentPages} />}>
                    <Route path="/student-dashboard" element={<StudentDashboard />} />
                    <Route path="/student-registrations" element={<StudentRegistrations />} />
                    <Route path="/student-ods" element={<StudentODs />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={ROLE_GROUPS.organizerPages} />}>
                    <Route path="/organizer-dashboard" element={<OrganizerDashboard />} />
                    <Route path="/organizer/events/:id" element={<EventWorkspace />} />
                    <Route path="/organizer/events/:id/:tab" element={<EventWorkspace />} />
                    <Route path="/create-event" element={<CreateEvent />} />
                    <Route path="/events/:id/edit" element={<EditEvent />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={ROLE_GROUPS.scannerPages} requireClubOrganizer />}>
                    <Route path="/volunteer-scanner" element={<VolunteerScanner />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={ROLE_GROUPS.approverPages} />}>
                    <Route path="/faculty-dashboard" element={<FacultyDashboard />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={ROLE_GROUPS.adminPages} />}>
                    <Route path="/admin-dashboard" element={<AdminDashboard />} />
                  </Route>
                </Route>
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ThemeModeProvider>
  );
}

export default App;
