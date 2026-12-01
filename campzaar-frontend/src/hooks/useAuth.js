import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('cz_user') || 'null');
      return cached && typeof cached.id === 'string' ? cached : null;
    } catch {
      localStorage.removeItem('cz_user');
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('cz_token'));
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const t = localStorage.getItem('cz_token');
    if (!t) {
      localStorage.removeItem('cz_user');
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.me();
      setUser(me);
      localStorage.setItem('cz_user', JSON.stringify(me));
    } catch (error) {
      if (error.status === 401 || error.status === 404) {
        localStorage.removeItem('cz_token');
        localStorage.removeItem('cz_user');
        setToken(null);
        setUser(null);
      } else {
        console.error('Unable to refresh the signed-in user:', error);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUser(); }, [loadUser]);

  const login = async (email, password) => {
    const { token: t, user: u } = await api.login({ email, password });
    localStorage.setItem('cz_token', t);
    localStorage.setItem('cz_user', JSON.stringify(u));
    setToken(t);
    setUser(u);
    return u;
  };

  const register = async (data) => {
    const { token: t, user: u } = await api.register(data);
    localStorage.setItem('cz_token', t);
    localStorage.setItem('cz_user', JSON.stringify(u));
    setToken(t);
    setUser(u);
    return u;
  };

  const logout = () => {
    localStorage.removeItem('cz_token');
    localStorage.removeItem('cz_user');
    setToken(null);
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const me = await api.me();
      setUser(me);
      localStorage.setItem('cz_user', JSON.stringify(me));
      return me;
    } catch (error) {
      if (error.status === 401 || error.status === 404) {
        localStorage.removeItem('cz_token');
        localStorage.removeItem('cz_user');
        setToken(null);
        setUser(null);
      }
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
