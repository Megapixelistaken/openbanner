import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export interface AppConfig {
  auth: boolean;
  youtube: boolean;
  derivedMetricsApproved: boolean;
  serverRender: boolean;
}
export interface User {
  id: string;
  name: string;
  email: string | null;
  /** True for an anonymous cloud account created to host overlays. */
  guest: boolean;
}

interface Session {
  loading: boolean;
  config: AppConfig;
  user: User | null;
  /** Signed in with an identity (not an anonymous cloud account). */
  signedIn: boolean;
  /** False when the API cannot be reached; local features still work. */
  online: boolean;
  refresh: () => Promise<void>;
}

const NO_CONFIG: AppConfig = { auth: false, youtube: false, derivedMetricsApproved: false, serverRender: false };
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState({ loading: true, config: NO_CONFIG, user: null as User | null, online: true });
  const refresh = useCallback(async () => {
    try {
      const [config, me] = await Promise.all([
        api<AppConfig>('/api/config'),
        // Losing the database must not hide the rest of the app.
        api<{ user: User | null }>('/api/me').catch(() => null),
      ]);
      setState({ loading: false, config, user: me?.user ?? null, online: me !== null });
    } catch {
      setState({ loading: false, config: NO_CONFIG, user: null, online: false });
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);
  return <Ctx value={{ ...state, signedIn: !!state.user && !state.user.guest, refresh }}>{children}</Ctx>;
}

export function useSession() {
  const value = useContext(Ctx);
  if (!value) throw new Error('SessionProvider missing');
  return value;
}
