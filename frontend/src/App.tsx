import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { ThemeModeProvider } from './context/ThemeModeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { PublicOnlyRoute } from './components/common/PublicOnlyRoute';
import { Layout } from './components/common/Layout';

import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { Unauthorized } from './pages/Unauthorized';
import { NotFound } from './pages/NotFound';
import { LandingPage } from './pages/LandingPage';








/**
 * Route-level code splitting. Only the landing page, sign-in and registration are in
 * the entry bundle; every other surface is fetched when it is first opened. This
 * matters most for the scanner (which pulls in a camera/QR library) and the
 * dashboards (which pull in charting) — a student browsing events downloads neither.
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
const CreateEvent = lazy(() => import('./pages/organizer/CreateEvent').then((m) => ({ default: m.CreateEvent })));
const EditEvent = lazy(() => import('./pages/organizer/EditEvent').then((m) => ({ default: m.EditEvent })));
const VolunteerScanner = lazy(() => import('./pages/volunteer/VolunteerScanner').then((m) => ({ default: m.VolunteerScanner })));
const FacultyDashboard = lazy(() => import('./pages/faculty/FacultyDashboard').then((m) => ({ default: m.FacultyDashboard })));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const VerifyOD = lazy(() => import('./pages/VerifyOD').then((m) => ({ default: m.VerifyOD })));

const RouteFallback = () => (
  <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
    <CircularProgress size={28} />
  </Box>
);

const RoleRedirect = () => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  switch (user.role) {
    case 'STUDENT': return <Navigate to="/student-dashboard" replace />;
    case 'FACULTY': return <Navigate to="/organizer-dashboard" replace />;
    case 'HOD': return <Navigate to="/faculty-dashboard" replace />;
    case 'ADMIN': return <Navigate to="/admin-dashboard" replace />;
    default: return <Navigate to="/events" replace />;
  }
};

function App() {
  return (
    <ThemeModeProvider>
      <LanguageProvider>
        <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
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

                {/* Standard Student Routes */}
                <Route element={<ProtectedRoute allowedRoles={['STUDENT', 'ADMIN']} />}>
                  <Route path="/student-dashboard" element={<StudentDashboard />} />
                  <Route path="/student-registrations" element={<StudentRegistrations />} />
                  <Route path="/student-ods" element={<StudentODs />} />
                </Route>

                {/* Faculty & HOD Organizer Routes */}
                <Route element={<ProtectedRoute allowedRoles={['FACULTY', 'HOD', 'ADMIN']} />}>
                  <Route path="/organizer-dashboard" element={<OrganizerDashboard />} />
                  <Route path="/create-event" element={<CreateEvent />} />
                  <Route path="/events/:id/edit" element={<EditEvent />} />
                </Route>

                {/* Scanner Route (Faculty, HOD, Admin, and Volunteer Students) */}
                <Route element={<ProtectedRoute allowedRoles={['STUDENT', 'FACULTY', 'HOD', 'ADMIN']} requireClubOrganizer />}>
                  <Route path="/volunteer-scanner" element={<VolunteerScanner />} />
                </Route>

                {/* HOD Approver Route */}
                <Route element={<ProtectedRoute allowedRoles={['HOD', 'ADMIN']} />}>
                  <Route path="/faculty-dashboard" element={<FacultyDashboard />} />
                </Route>

                <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                  <Route path="/admin-dashboard" element={<AdminDashboard />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
      </LanguageProvider>
    </ThemeModeProvider>
  );
}

export default App;
