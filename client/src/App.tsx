import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RoleGuard } from './components/RoleGuard';
import { useAuth } from './context/AuthContext';

const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const MemberDashboard = lazy(() => import('./pages/MemberDashboard'));
const AdvisorDashboard = lazy(() => import('./pages/AdvisorDashboard'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const AccountsPage = lazy(() => import('./pages/AccountsPage'));
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'));
const CreditFacilitiesPage = lazy(() => import('./pages/CreditFacilitiesPage'));
const MonthlyPlanPage = lazy(() => import('./pages/MonthlyPlanPage'));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'));
const GoalsPage = lazy(() => import('./pages/GoalsPage'));
const BecomeAdvisorPage = lazy(() => import('./pages/BecomeAdvisorPage'));
const DiscoverAdvisorsPage = lazy(() => import('./pages/DiscoverAdvisorsPage'));
const PublicAdvisorProfilePage = lazy(() => import('./pages/PublicAdvisorProfilePage'));
const HireAdvisorPage = lazy(() => import('./pages/HireAdvisorPage'));
const MyEngagementsPage = lazy(() => import('./pages/MyEngagementsPage'));
const PaymentsPage = lazy(() => import('./pages/PaymentsPage'));
const ProfileSettingsPage = lazy(() => import('./pages/ProfileSettingsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const ProfileEditorPage = lazy(() => import('./pages/advisor/ProfileEditorPage'));
const ServicesManagerPage = lazy(() => import('./pages/advisor/ServicesManagerPage'));
const AdvisorRequestsPage = lazy(() => import('./pages/advisor/AdvisorRequestsPage'));
const AdvisorClientsPage = lazy(() => import('./pages/advisor/AdvisorClientsPage'));
const AdvisorClientDetailPage = lazy(() => import('./pages/advisor/AdvisorClientDetailPage'));
const AdvisorApplicationsPage = lazy(() => import('./pages/admin/AdvisorApplicationsPage'));
const ModerationQueuePage = lazy(() => import('./pages/admin/ModerationQueuePage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const SystemCategoriesPage = lazy(() => import('./pages/admin/SystemCategoriesPage'));
const InsightsPage = lazy(() => import('./pages/admin/InsightsPage'));

function RoleHome() {
  const { role } = useAuth();
  if (role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (role === 'ADVISOR') return <Navigate to="/advisor" replace />;
  return <Navigate to="/member" replace />;
}

// UI guards are cosmetic only. Every route below maps to server endpoints that repeat
// authentication, explicit allow-set RBAC, and resource ownership/engagement checks.
function MemberArea({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <RoleGuard allow={['MEMBER', 'ADVISOR', 'ADMIN']} fallback={<Navigate to="/" replace />}>
        {children}
      </RoleGuard>
    </ProtectedRoute>
  );
}
function AdvisorArea({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <RoleGuard allow={['ADVISOR']} fallback={<Navigate to="/" replace />}>
        {children}
      </RoleGuard>
    </ProtectedRoute>
  );
}
function AdminArea({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <RoleGuard allow={['ADMIN']} fallback={<Navigate to="/" replace />}>
        {children}
      </RoleGuard>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="async-state" role="status">
          Loading page…
        </div>
      }
    >
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <RoleHome />
            </ProtectedRoute>
          }
        />

        <Route
          path="/member"
          element={
            <MemberArea>
              <MemberDashboard />
            </MemberArea>
          }
        />
        <Route
          path="/accounts"
          element={
            <MemberArea>
              <AccountsPage />
            </MemberArea>
          }
        />
        <Route
          path="/credit"
          element={
            <MemberArea>
              <CreditFacilitiesPage />
            </MemberArea>
          }
        />
        <Route
          path="/portfolio"
          element={
            <MemberArea>
              <PortfolioPage />
            </MemberArea>
          }
        />
        <Route
          path="/transactions"
          element={
            <MemberArea>
              <TransactionsPage />
            </MemberArea>
          }
        />
        <Route
          path="/monthly-plan"
          element={
            <MemberArea>
              <MonthlyPlanPage />
            </MemberArea>
          }
        />
        <Route
          path="/categories"
          element={
            <MemberArea>
              <Navigate to="/transactions" replace />
            </MemberArea>
          }
        />
        <Route
          path="/budgets"
          element={
            <MemberArea>
              <BudgetsPage />
            </MemberArea>
          }
        />
        <Route
          path="/goals"
          element={
            <MemberArea>
              <GoalsPage />
            </MemberArea>
          }
        />
        <Route
          path="/become-advisor"
          element={
            <MemberArea>
              <BecomeAdvisorPage />
            </MemberArea>
          }
        />
        <Route
          path="/advisors"
          element={
            <MemberArea>
              <DiscoverAdvisorsPage />
            </MemberArea>
          }
        />
        <Route
          path="/advisors/:id"
          element={
            <MemberArea>
              <PublicAdvisorProfilePage />
            </MemberArea>
          }
        />
        <Route
          path="/advisors/:advisorId/hire"
          element={
            <MemberArea>
              <HireAdvisorPage />
            </MemberArea>
          }
        />
        <Route
          path="/engagements"
          element={
            <MemberArea>
              <MyEngagementsPage />
            </MemberArea>
          }
        />
        <Route
          path="/payments"
          element={
            <MemberArea>
              <PaymentsPage />
            </MemberArea>
          }
        />
        <Route
          path="/profile"
          element={
            <MemberArea>
              <ProfileSettingsPage />
            </MemberArea>
          }
        />
        <Route
          path="/notifications"
          element={
            <MemberArea>
              <NotificationsPage />
            </MemberArea>
          }
        />
        <Route
          path="/settings"
          element={
            <MemberArea>
              <SettingsPage />
            </MemberArea>
          }
        />

        <Route
          path="/advisor"
          element={
            <AdvisorArea>
              <AdvisorDashboard />
            </AdvisorArea>
          }
        />
        <Route
          path="/advisor/profile"
          element={
            <AdvisorArea>
              <ProfileEditorPage />
            </AdvisorArea>
          }
        />
        <Route
          path="/advisor/services"
          element={
            <AdvisorArea>
              <ServicesManagerPage />
            </AdvisorArea>
          }
        />
        <Route
          path="/advisor/requests"
          element={
            <AdvisorArea>
              <AdvisorRequestsPage />
            </AdvisorArea>
          }
        />
        <Route
          path="/advisor/clients"
          element={
            <AdvisorArea>
              <AdvisorClientsPage />
            </AdvisorArea>
          }
        />
        <Route
          path="/advisor/clients/:memberId"
          element={
            <AdvisorArea>
              <AdvisorClientDetailPage />
            </AdvisorArea>
          }
        />

        <Route
          path="/admin"
          element={
            <AdminArea>
              <AdminDashboard />
            </AdminArea>
          }
        />
        <Route
          path="/admin/applications"
          element={
            <AdminArea>
              <AdvisorApplicationsPage />
            </AdminArea>
          }
        />
        <Route
          path="/admin/moderation"
          element={
            <AdminArea>
              <ModerationQueuePage />
            </AdminArea>
          }
        />
        <Route
          path="/admin/users"
          element={
            <AdminArea>
              <UsersPage />
            </AdminArea>
          }
        />
        <Route
          path="/admin/categories"
          element={
            <AdminArea>
              <SystemCategoriesPage />
            </AdminArea>
          }
        />
        <Route
          path="/admin/insights"
          element={
            <AdminArea>
              <InsightsPage />
            </AdminArea>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
