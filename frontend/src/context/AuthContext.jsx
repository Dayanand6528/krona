import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('tf_token');
    if (!token) {
      setUser(null);
      setUnreadCount(0);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setUnreadCount(data.unread_notifications || 0);
    } catch {
      localStorage.removeItem('tf_token');
      setUser(null);
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('tf_token', data.token);
    setUser(data.user);
    await refreshUser();
    return data.user;
  };

  const loginWithOtp = async (email, code) => {
    const { data } = await api.post('/auth/verify-login-otp', { email, code });
    localStorage.setItem('tf_token', data.token);
    setUser(data.user);
    await refreshUser();
    return data.user;
  };

  const register = async (name, email, password, otp) => {
    const { data } = await api.post('/auth/register', { name, email, password, otp });
    localStorage.setItem('tf_token', data.token);
    setUser(data.user);
    await refreshUser();
    return data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore logout network error
    }
    localStorage.removeItem('tf_token');
    setUser(null);
    setUnreadCount(0);
  };

  return (
    <AuthContext.Provider value={{ user, loading, unreadCount, setUnreadCount, login, loginWithOtp, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
