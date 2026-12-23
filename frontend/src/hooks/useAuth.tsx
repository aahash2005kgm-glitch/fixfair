import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, setCsrfToken } from "../services/api";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  eventIds: number[];
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  registerOrganiser: (name: string, email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [eventIds, setEventIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await api.me();
      setUser(data.user);
      setEventIds(data.event_ids);
      setCsrfToken(data.csrf_token);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        setEventIds([]);
        setCsrfToken("");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.login(email, password);
    setUser(data.user);
    setEventIds(data.event_ids);
    setCsrfToken(data.csrf_token);
    return data.user;
  }, []);

  const registerOrganiser = useCallback(async (name: string, email: string, password: string) => {
    const data = await api.registerOrganiser(name, email, password);
    setUser(data.user);
    setEventIds(data.event_ids);
    setCsrfToken(data.csrf_token);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // clear locally regardless
    }
    setUser(null);
    setEventIds([]);
    setCsrfToken("");
  }, []);

  return (
    <AuthContext.Provider value={{ user, eventIds, loading, login, registerOrganiser, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
