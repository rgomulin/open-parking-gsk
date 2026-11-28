import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AuthResponse,
  AuthUser,
  FlashCallChallenge,
  LoginByEmailDto,
  LoginByPhoneDto,
} from '@gsk/shared';
import { PDN_CONSENT_REQUIRED_EVENT, api, getToken, setToken } from '../api/client';

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  loginPhone: (dto: LoginByPhoneDto) => Promise<void>;
  loginEmail: (dto: LoginByEmailDto) => Promise<void>;
  requestFlashCall: (phone: string) => Promise<FlashCallChallenge>;
  verifyFlashCall: (phone: string, code: string, requestId?: string) => Promise<void>;
  acceptConsent: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  const applyAuth = useCallback((response: AuthResponse) => {
    setToken(response.accessToken);
    setUser(response.user);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await api<AuthUser>('/auth/me');
    setUser(me);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    refreshUser()
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, [refreshUser]);

  useEffect(() => {
    const syncWithServer = () => {
      if (!getToken()) return;
      void refreshUser().catch(() => setToken(null));
    };
    // Любой 403 с кодом PDN_CONSENT_* мгновенно перерисует кабинет в модалку.
    window.addEventListener(PDN_CONSENT_REQUIRED_EVENT, syncWithServer);
    // Если согласие отозвали в другой вкладке/на сервере — подхватим при возврате в приложение.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncWithServer();
    };
    window.addEventListener('focus', syncWithServer);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(PDN_CONSENT_REQUIRED_EVENT, syncWithServer);
      window.removeEventListener('focus', syncWithServer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      loginPhone: async (dto) => {
        applyAuth(await api<AuthResponse>('/auth/login/phone', { method: 'POST', body: dto, token: null }));
      },
      loginEmail: async (dto) => {
        applyAuth(await api<AuthResponse>('/auth/login/email', { method: 'POST', body: dto, token: null }));
      },
      requestFlashCall: (phone) =>
        api<FlashCallChallenge>('/auth/flash-call/request', {
          method: 'POST',
          body: { phone },
          token: null,
        }),
      verifyFlashCall: async (phone, code, requestId) => {
        applyAuth(
          await api<AuthResponse>('/auth/flash-call/verify', {
            method: 'POST',
            body: { phone, code, requestId },
            token: null,
          }),
        );
      },
      acceptConsent: async () => {
        const updated = await api<AuthUser>('/auth/consent', { method: 'POST', body: { consent: true } });
        setUser(updated);
      },
      refreshUser,
      logout: () => {
        setToken(null);
        setUser(null);
      },
    }),
    [applyAuth, ready, refreshUser, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth должен использоваться внутри AuthProvider');
  return context;
}
