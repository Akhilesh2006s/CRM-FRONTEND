import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { apiService, setDeviceSignedOutHandler } from '../services/api';
import { submitLogin } from '../services/login';
import { restoreSession } from '../services/restoreSession';
import { clearCredentials, commitLogin, commitRestoredUser, isCurrentSession, readCredentials, replaceStoredSession } from '../services/sessionStorage';

interface User {
  permissions?: string[];
  isSuperAdmin?: boolean;
  rbacEnabled?: boolean;
  _id: string;
  name: string;
  email: string;
  role: string;
  roles?: string[];
  hasCompletedFirstTimeSetup?: boolean;
  mustChangePassword?: boolean;
}

interface AuthContextType {
  user: User | null;
  isFirstTime: boolean;
  loading: boolean;
  login: (mobile: string, password: string, recoveryCode?: string) => Promise<void>;
  completePasswordChange: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Survives Fast Refresh so the app does not flash to login / a blank screen. */
let sessionUser: User | null = null;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(sessionUser);
  const [loading, setLoading] = useState(!sessionUser);
  const activeToken = useRef('');

  const setUser = (next: User | null) => {
    sessionUser = next;
    setUserState(next);
  };

  // The login moved to another phone (or Admin reset this one): log out here, once.
  useEffect(() => {
    let shown = false;
    setDeviceSignedOutHandler((message, authorization) => {
      if (!activeToken.current || (authorization && authorization !== `Bearer ${activeToken.current}`)) return;
      void logout().catch((error) => console.error('Could not clear the revoked session:', error));
      if (!shown) {
        shown = true;
        Alert.alert('Signed out', message, [{ text: 'OK', onPress: () => { shown = false; } }]);
      }
    });
    return () => setDeviceSignedOutHandler(null);
  }, []);

  useEffect(() => {
    void checkAuth();
  }, []);

  useEffect(() => {
    console.log('Auth state:', { user: user?.email || 'null', loading, isFirstTime: user ? !user.hasCompletedFirstTimeSetup : false });
  }, [user, loading]);

  const checkAuth = async () => {
    try {
      const credentials = await readCredentials();
      if (!credentials || !isCurrentSession(credentials.revision)) return;
      const { revision, token, userData } = credentials;
      const parsed = JSON.parse(userData);
      const id = parsed?._id || parsed?.id;
      if (!id) return;

      activeToken.current = token;
      apiService.setToken(token);
      const cached: User = { ...parsed, _id: id };
      const restored = await restoreSession(cached);
      if (!isCurrentSession(revision) || activeToken.current !== token) return;

      if (!restored) {
        await logout();
        return;
      }
      await commitRestoredUser(credentials, restored === cached ? null : JSON.stringify(restored), () => setUser(restored));
    } catch (error) {
      console.error('Auth check error:', error);
    } finally {
      setLoading(false);
    }
  };

  const login = async (mobile: string, password: string, recoveryCode?: string) => {
    try {
      console.log('Attempting login with mobile:', mobile);
      await commitLogin(async () => {
        const { token, ...userData } = await submitLogin(mobile, password, recoveryCode);
        if (!token) throw new Error('No token received from server');
        const id = userData._id || userData.id;
        return { token, user: id ? { ...userData, _id: id } : userData };
      }, (token, authenticatedUser) => {
        activeToken.current = token;
        apiService.setToken(token);
        setUser(authenticatedUser);
      });
    } catch (error: any) {
      console.error('Login error:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status,
        code: error.code,
      });

      throw error;
    }
  };

  const completePasswordChange = async (token: string) => {
    if (!sessionUser || !token) return;
    const next = { ...sessionUser, mustChangePassword: false };
    await replaceStoredSession(token, next);
    activeToken.current = token;
    apiService.setToken(token);
    setUser(next);
  };

  const logout = async () => {
    const clearing = clearCredentials();
    activeToken.current = '';
    setUser(null);
    apiService.setToken('');
    await clearing;
  };

  const isFirstTime = user ? !user.hasCompletedFirstTimeSetup : false;

  return (
    <AuthContext.Provider value={{ user, isFirstTime, loading, login, completePasswordChange, logout, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
