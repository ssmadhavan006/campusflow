import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { api, refreshSession, setAccessToken, setUnauthorizedHandler } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { User } from '../types/domain';
import { clearAllOnLogout } from '../utils/gateQueue';

interface ProfileUpdatePayload {
  name?: string;
  rollNumber?: string;
  department?: string;
  class?: string;
  section?: string;
  emailNotificationsEnabled?: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  explicitLogout: boolean;
  login: (email: string, password: string) => Promise<void>;
  googleLogin: (token: string) => Promise<void>;
  register: (data: { email: string; password: string; name: string }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: ProfileUpdatePayload) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [explicitLogout, setExplicitLogout] = useState<boolean>(false);
  // Prevent React StrictMode's double-mount in dev from running restoreSession twice.
  const hasRestoredRef = useRef(false);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setAccessToken(null);
      disconnectSocket();
      clearAllOnLogout().catch(() => undefined);
    });

    if (!hasRestoredRef.current) {
      hasRestoredRef.current = true;
      (async () => {
        try {
          await refreshSession();
          const userRes = await api.get('/auth/me');
          setUser(userRes.data.data.user);
          connectSocket();
        } catch {
          setUser(null);
        } finally {
          setLoading(false);
        }
      })();
    }

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password });
    const { user: loggedInUser, accessToken } = res.data.data;
    setExplicitLogout(false);
    setAccessToken(accessToken);
    setUser(loggedInUser);
    connectSocket();
  };

  const googleLogin = async (token: string) => {
    const res = await api.post('/auth/google-login', { token });
    const { user: loggedInUser, accessToken } = res.data.data;
    setExplicitLogout(false);
    setAccessToken(accessToken);
    setUser(loggedInUser);
    connectSocket();
  };

  const register = async (data: { email: string; password: string; name: string }) => {
    setExplicitLogout(false);
    await api.post('/auth/register', data);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setExplicitLogout(true);
      setUser(null);
      setAccessToken(null);
      disconnectSocket();
      clearAllOnLogout().catch(() => undefined);
    }
  };

  const updateProfile = async (data: ProfileUpdatePayload) => {
    const res = await api.put('/users/profile', data);
    setUser(res.data.data.user);
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await api.post('/auth/change-password', { currentPassword, newPassword });
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, explicitLogout, login, googleLogin, register, logout, updateProfile, changePassword }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
