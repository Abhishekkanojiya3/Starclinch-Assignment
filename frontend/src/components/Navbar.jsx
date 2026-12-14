import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const onLogout = async () => {
    try {
      await logout();
      toast('Logged out. "Logout" trigger fired.', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
    navigate('/login');
  };

  return (
    <header className="nav">
      <Link to="/" className="brand">🔔 NotifyHub</Link>
      {user ? (
        <nav>
          <NavLink to="/" end>Home</NavLink>
          {user.is_admin && <NavLink to="/admin" end>Notification Settings</NavLink>}
          {user.is_admin && <NavLink to="/admin/logs">Logs</NavLink>}
          <NavLink to="/help">Help</NavLink>
          <span className="muted small hide-sm">{user.email}</span>
          <button className="btn btn-ghost" onClick={onLogout}>Log out</button>
        </nav>
      ) : (
        <nav>
          <NavLink to="/help">How it works</NavLink>
          <NavLink to="/login">Log in</NavLink>
        </nav>
      )}
    </header>
  );
}
