import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

// The household shares one password; signing in makes a session token that
// stays in localStorage until sign-out (or until the server forgets it).
export function AuthProvider({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // On mount: check that a saved token is still a live session.
  useEffect(() => {
    let cancelled = false;

    async function checkAuth() {
      if (!api.getToken()) {
        setIsLoading(false);
        return;
      }
      try {
        await api.checkSession();
        if (!cancelled) setIsAuthenticated(true);
      } catch {
        api.clearToken();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    checkAuth();
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (password) => {
    const data = await api.login(password);
    setIsAuthenticated(true);
    return data;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setIsAuthenticated(false);
  }, []);

  const value = { isAuthenticated, isLoading, login, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === null) {
    throw new Error('useAuth must be used inside an <AuthProvider>');
  }
  return ctx;
}
