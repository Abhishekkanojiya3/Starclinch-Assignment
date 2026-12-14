import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { linkPushUser, unlinkPushUser } from '../push';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!api.hasSession()) { setLoading(false); return; }
    api.me()
      .then((u) => { setUser(u); api.heartbeat().catch(() => {}); linkPushUser(u); })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const u = await api.login(email, password);
    setUser(u);
    linkPushUser(u);
    return u;
  }, []);

  const register = useCallback(async (payload) => {
    const u = await api.register(payload);
    setUser(u);
    linkPushUser(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    unlinkPushUser();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
