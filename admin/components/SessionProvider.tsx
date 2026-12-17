'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { sessionStore } from '@/lib/api';
import { authApi, type Me, type SessionResponse } from '@/lib/auth';

const COMPANY_KEY = 'safer.company';

type State = { status: 'loading' | 'out' | 'in'; me: Me | null; companyId: string };
type SessionApi = State & {
  /** Keeps the answer of a sign-in or a refresh. */
  accept: (res: SessionResponse) => void;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  setCompanyId: (id: string) => void;
  /** Permissions of the signed-in person in the acting company. */
  can: (permission: string) => boolean;
};

const Ctx = createContext<SessionApi | null>(null);

export const useSession = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSession needs SessionProvider');
  return ctx;
};

const pickCompany = (me: Me, wanted: string) => me.memberships.find((m) => m.company_id === wanted)?.company_id ?? me.memberships[0]?.company_id ?? '';

/**
 * The browser keeps no token it can read: the session is an httpOnly cookie. On every page load the refresh cookie is
 * traded for a new session, which also returns the CSRF token (held in memory only).
 */
export default function SessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading', me: null, companyId: '' });

  const apply = useCallback((me: Me) => {
    const companyId = pickCompany(me, window.localStorage.getItem(COMPANY_KEY) ?? '');
    sessionStore.companyId = companyId;
    sessionStore.tenantId = companyId ? '' : (me.tenants[0]?.id ?? '');
    setState({ status: 'in', me, companyId });
  }, []);

  useEffect(() => {
    let live = true;
    void authApi.restore().then((res) => {
      if (!live) return;
      if (res) apply(res);
      else setState({ status: 'out', me: null, companyId: '' });
    });
    return () => {
      live = false;
    };
  }, [apply]);

  const value = useMemo<SessionApi>(
    () => ({
      ...state,
      accept: (res) => apply(res),
      signOut: async () => {
        await authApi.logout();
        setState({ status: 'out', me: null, companyId: '' });
      },
      reload: async () => apply(await authApi.me()),
      setCompanyId: (id) => {
        window.localStorage.setItem(COMPANY_KEY, id);
        sessionStore.companyId = id;
        setState((s) => ({ ...s, companyId: id }));
      },
      can: (permission) => !!state.me?.memberships.find((m) => m.company_id === state.companyId)?.permissions.includes(permission),
    }),
    [state, apply],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
