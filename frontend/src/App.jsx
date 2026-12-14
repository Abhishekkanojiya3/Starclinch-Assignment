import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { warmUp } from './api/client';
import Navbar from './components/Navbar';
import { useAuth } from './context/AuthContext';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import HomePage from './pages/HomePage';
import AdminPage from './pages/AdminPage';
import LogsPage from './pages/LogsPage';
import HelpPage from './pages/HelpPage';
import { USE_MOCK } from './api';

function Protected({ children, admin }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page center muted">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && !user.is_admin) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  useEffect(() => { if (!USE_MOCK) warmUp(); }, []);

  return (
    <>
      {USE_MOCK && (
        <div className="mock-banner">
          Mock mode: data lives in this browser only. Set <code>VITE_USE_MOCK=false</code> to use the Django backend.
        </div>
      )}
      <Navbar />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/" element={<Protected><HomePage /></Protected>} />
        <Route path="/admin" element={<Protected admin><AdminPage /></Protected>} />
        <Route path="/admin/logs" element={<Protected admin><LogsPage /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
