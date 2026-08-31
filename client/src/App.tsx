import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RoleGuard } from './components/RoleGuard';
import Login from './pages/Login';
import Register from './pages/Register';
import MemberDashboard from './pages/MemberDashboard';
import AdvisorDashboard from './pages/AdvisorDashboard';
import AdminDashboard from './pages/AdminDashboard';

// '/' → the current role's own dashboard. This is where Login/Register's navigate('/') lands.
// It runs inside ProtectedRoute, so a user is guaranteed to exist by the time this renders.
function RoleHome() {
  const { role } = useAuth();
  if (role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (role === 'ADVISOR') return <Navigate to="/advisor" replace />;
  return <Navigate to="/member" replace />;
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Post-login redirect: '/' sends each role to its own dashboard */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <RoleHome />
          </ProtectedRoute>
        }
      />

      {/* Protected + role-routed dashboards. RoleGuard here is a UI convenience (the SERVER
          enforces every real action — rule #9); a wrong-role visit redirects home. */}
      <Route
        path="/member"
        element={
          <ProtectedRoute>
            <RoleGuard allow={['MEMBER']} fallback={<Navigate to="/" replace />}>
              <MemberDashboard />
            </RoleGuard>
          </ProtectedRoute>
        }
      />
      <Route
        path="/advisor"
        element={
          <ProtectedRoute>
            <RoleGuard allow={['ADVISOR']} fallback={<Navigate to="/" replace />}>
              <AdvisorDashboard />
            </RoleGuard>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <RoleGuard allow={['ADMIN']} fallback={<Navigate to="/" replace />}>
              <AdminDashboard />
            </RoleGuard>
          </ProtectedRoute>
        }
      />

      {/* Unknown path → home (redirects to the right dashboard, or /login if not signed in). */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
