import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Dashboard } from './pages/Dashboard';
import { Customers } from './pages/Customers';
import { CustomerDetail } from './pages/CustomerDetail';
import { Profile } from './pages/Profile';
import { AdminLayout } from './layouts/AdminLayout';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminStores } from './pages/admin/AdminStores';
import { AdminBroadcast } from './pages/admin/AdminBroadcast';
import { AdminProfile } from './pages/admin/AdminProfile';

import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';

const LoadingScreen: React.FC<{ dark?: boolean }> = ({ dark }) => (
  <div
    className={`flex flex-col items-center justify-center min-h-screen space-y-4 ${
      dark ? 'bg-slate-950' : 'bg-gray-50 dark:bg-slate-950'
    }`}
  >
    <div className="w-12 h-12 border-4 border-indigo-600 dark:border-indigo-500 border-t-transparent rounded-full animate-spin" />
    <p className={`font-medium text-sm ${dark ? 'text-slate-400' : 'text-gray-500 dark:text-slate-400'}`}>
      Tizim yuklanmoqda...
    </p>
  </div>
);

/** Authenticated users never see login/register again. */
const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return <LoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to={user?.role === 'SUPER_ADMIN' ? '/admin' : '/dashboard'} replace />;
  }
  return <>{children}</>;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role === 'SUPER_ADMIN') return <Navigate to="/admin" replace />;

  return <>{children}</>;
};

const SuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, loading } = useAuth();

  if (loading) return <LoadingScreen dark />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.role !== 'SUPER_ADMIN') return <Navigate to="/dashboard" replace />;

  return <>{children}</>;
};

function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route
                path="/login"
                element={
                  <PublicOnlyRoute>
                    <Login />
                  </PublicOnlyRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicOnlyRoute>
                    <Register />
                  </PublicOnlyRoute>
                }
              />

              {/* Protected User Panel Routes (under /dashboard/*) */}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Navigate to="/dashboard" replace />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <AppLayout>
                      <Dashboard />
                    </AppLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/customers"
                element={
                  <ProtectedRoute>
                    <AppLayout>
                      <Customers />
                    </AppLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/customers/:id"
                element={
                  <ProtectedRoute>
                    <AppLayout>
                      <CustomerDetail />
                    </AppLayout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/profile"
                element={
                  <ProtectedRoute>
                    <AppLayout>
                      <Profile />
                    </AppLayout>
                  </ProtectedRoute>
                }
              />

              {/* Independent Super Admin Panel Routes */}
              <Route
                path="/admin"
                element={
                  <SuperAdminRoute>
                    <AdminLayout>
                      <AdminDashboard />
                    </AdminLayout>
                  </SuperAdminRoute>
                }
              />
              <Route
                path="/admin/stores"
                element={
                  <SuperAdminRoute>
                    <AdminLayout>
                      <AdminStores />
                    </AdminLayout>
                  </SuperAdminRoute>
                }
              />
              <Route
                path="/admin/broadcast"
                element={
                  <SuperAdminRoute>
                    <AdminLayout>
                      <AdminBroadcast />
                    </AdminLayout>
                  </SuperAdminRoute>
                }
              />
              <Route
                path="/admin/profile"
                element={
                  <SuperAdminRoute>
                    <AdminLayout>
                      <AdminProfile />
                    </AdminLayout>
                  </SuperAdminRoute>
                }
              />

              {/* Fallback route */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
