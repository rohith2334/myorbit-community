import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './AuthProvider';
import { ThemeProvider } from './ThemeProvider';
import { ProtectedRoute } from './ProtectedRoute';
import { AppShell } from '../components/layout/AppShell';
import { LoadingSkeleton } from '../components/ui';

const LoginPage = lazy(() => import('../features/auth/LoginPage').then((module) => ({ default: module.LoginPage })));
const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const TodayPage = lazy(() => import('../features/today/TodayPage').then((module) => ({ default: module.TodayPage })));
const ExpensesPage = lazy(() => import('../features/expenses/ExpensesPage').then((module) => ({ default: module.ExpensesPage })));
const HabitsPage = lazy(() => import('../features/habits/HabitsPage').then((module) => ({ default: module.HabitsPage })));
const PeoplePage = lazy(() => import('../features/people/PeoplePage').then((module) => ({ default: module.PeoplePage })));
const HabitDetailPage = lazy(() => import('../features/habits/HabitDetailPage').then((module) => ({ default: module.HabitDetailPage })));
const AdvancedFinancePage = lazy(() => import('../features/advanced/AdvancedFinancePage').then((module) => ({ default: module.AdvancedFinancePage })));
const CalendarPage = lazy(() => import('../features/advanced/CalendarPage').then((module) => ({ default: module.CalendarPage })));
const ReportsPage = lazy(() => import('../features/advanced/ReportsPage').then((module) => ({ default: module.ReportsPage })));
const DataSettingsPage = lazy(() => import('../features/advanced/DataSettingsPage').then((module) => ({ default: module.DataSettingsPage })));

function PageFallback() {
  return <main className="auth-loading"><LoadingSkeleton lines={4} /></main>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Navigate replace to="/today" />} path="/" />
            <Route element={<Suspense fallback={<PageFallback />}><LoginPage /></Suspense>} path="/login" />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell>
                    <Suspense fallback={<PageFallback />}><Outlet /></Suspense>
                  </AppShell>
                </ProtectedRoute>
              }
            >
              <Route element={<DashboardPage />} path="/dashboard" />
              <Route element={<TodayPage />} path="/today" />
              <Route element={<HabitsPage />} path="/habits" />
              <Route element={<HabitDetailPage />} path="/habits/:habitId" />
              <Route element={<ExpensesPage />} path="/expenses" />
              <Route element={<PeoplePage />} path="/people" />
              <Route element={<CalendarPage />} path="/calendar" />
              <Route element={<AdvancedFinancePage />} path="/finance-tools" />
              <Route element={<ReportsPage />} path="/reports" />
              <Route element={<DataSettingsPage />} path="/settings" />
            </Route>
            <Route element={<Navigate replace to="/today" />} path="*" />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
