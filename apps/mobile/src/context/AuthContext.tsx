import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AuthResponse,
  AuthUser,
  FlashCallChallenge,
  LoginByEmailDto,
  LoginByPhoneDto,
} from '@gsk/shared';
import { api, getToken, setToken } from '../lib/api';
import { subscribeConsentRequired } from '../lib/consent';

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  /** Согласие 152-ФЗ отсутствует или отозвано — показываем модалку. */
  needsConsent: boolean;
  loginPhone: (dto: LoginByPhoneDto) => Promise<void>;
  loginEmail: (dto: LoginByEmailDto) => Promise<void>;
  requestFlashCall: (phone: string) => Promise<FlashCallChallenge>;
  verifyFlashCall: (phone: string, code: string, requestId?: string) => Promise<void>;
  acceptConsent: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  const applyAuth = useCallback(async (response: AuthResponse) => {
    await setToken(response.accessToken);
    setUser(response.user);
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await api<AuthUser>('/auth/me');
    setUser(me);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (await getToken()) await refreshUser();
      } catch {
        await setToken(null);
        if (mounted) setUser(null);
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshUser]);

  useEffect(() => {
    // Любой 403 PDN_CONSENT_* мгновенно перерисует кабинет в модалку.
    return subscribeConsentRequired(() => {
      void refreshUser().catch(() => setToken(null));
    });
  }, [refreshUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      needsConsent: user != null && !user.pdnConsentAt,
      loginPhone: async (dto) => {
        await applyAuth(
          await api<AuthResponse>('/auth/login/phone', { method: 'POST', body: dto, token: null }),
        );
      },
      loginEmail: async (dto) => {
        await applyAuth(
          await api<AuthResponse>('/auth/login/email', { method: 'POST', body: dto, token: null }),
        );
      },
      requestFlashCall: (phone) =>
        api<FlashCallChallenge>('/auth/flash-call/request', {
          method: 'POST',
          body: { phone },
          token: null,
        }),
      verifyFlashCall: async (phone, code, requestId) => {
        await applyAuth(
          await api<AuthResponse>('/auth/flash-call/verify', {
            method: 'POST',
            body: { phone, code, requestId },
            token: null,
          }),
        );
      },
      acceptConsent: async () => {
        setUser(await api<AuthUser>('/auth/consent', { method: 'POST', body: { consent: true } }));
      },
      refreshUser,
      logout: async () => {
        await setToken(null);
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
