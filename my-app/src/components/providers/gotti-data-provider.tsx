"use client";

/**
 * GottiDataProvider — the one place that polls the backend.
 *
 * - Holds the auth session (token + user) and exposes login/logout.
 * - Runs a single polling registry: every distinct API path has at most one timer, shared by
 *   all components that subscribe to it via usePolledApi(path). Timers run ONLY while logged in,
 *   pause while the tab is hidden, and are torn down on logout / unmount.
 * - Polls the user's sub-accounts and ledger and exposes them (plus the active sub-account).
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { ApiError, AUTH_CHANGED_EVENT, AuthSession, apiFetch, clearSession, getSession } from "@/lib/auth";
import {
  SUB_ACCOUNTS_PATH,
  TRANSACTIONS_PATH,
  getStoredActiveSubAccountId,
  normalizeSubAccounts,
  storeActiveSubAccountId,
} from "@/lib/user-store-service";
import { SubAccount } from "@/types/risk-profile";
import { TransactionRecord } from "@/types/user-data";

export const DEFAULT_POLL_MS = 5000;

// ------------------------------------------------------------------------------
// Polling registry (one timer per path, ref-counted subscribers)
// ------------------------------------------------------------------------------

interface Snapshot<T = unknown> {
  data: T | undefined;
  error: ApiError | null;
  loaded: boolean;
}

interface Entry {
  snapshot: Snapshot;
  listeners: Set<() => void>;
  intervalMs: number;
  timer: ReturnType<typeof setInterval> | null;
  inflight: Promise<void> | null;
}

const EMPTY_SNAPSHOT: Snapshot = { data: undefined, error: null, loaded: false };

class PollRegistry {
  private entries = new Map<string, Entry>();
  private enabled = false;

  getSnapshot(path: string | null): Snapshot {
    return (path && this.entries.get(path)?.snapshot) || EMPTY_SNAPSHOT;
  }

  subscribe(path: string, intervalMs: number, listener: () => void): () => void {
    let entry = this.entries.get(path);
    if (!entry) {
      entry = { snapshot: EMPTY_SNAPSHOT, listeners: new Set(), intervalMs, timer: null, inflight: null };
      this.entries.set(path, entry);
    }
    entry.intervalMs = Math.min(entry.intervalMs, intervalMs);
    entry.listeners.add(listener);
    if (this.enabled && !entry.timer) this.start(path, entry);
    return () => {
      const current = this.entries.get(path);
      if (!current) return;
      current.listeners.delete(listener);
      if (current.listeners.size === 0) {
        if (current.timer) clearInterval(current.timer);
        this.entries.delete(path);
      }
    };
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.entries.forEach((entry, path) => {
      if (enabled) {
        if (!entry.timer && entry.listeners.size > 0) this.start(path, entry);
      } else {
        if (entry.timer) clearInterval(entry.timer);
        entry.timer = null;
        entry.snapshot = EMPTY_SNAPSHOT;
        entry.listeners.forEach((l) => l());
      }
    });
  }

  /** Re-fetch now every subscribed path for which `match` is true. */
  async refresh(match: (path: string) => boolean = () => true): Promise<void> {
    const jobs: Promise<void>[] = [];
    this.entries.forEach((entry, path) => {
      if (match(path)) jobs.push(this.fetchNow(path, entry, true));
    });
    await Promise.all(jobs);
  }

  stopAll() {
    this.entries.forEach((entry) => {
      if (entry.timer) clearInterval(entry.timer);
      entry.timer = null;
    });
    this.enabled = false;
  }

  private start(path: string, entry: Entry) {
    void this.fetchNow(path, entry, true);
    entry.timer = setInterval(() => void this.fetchNow(path, entry, false), entry.intervalMs);
  }

  private fetchNow(path: string, entry: Entry, force: boolean): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    if (!force && typeof document !== "undefined" && document.hidden) return Promise.resolve();
    if (entry.inflight) {
      // A forced refresh (e.g. right after a deposit) must not reuse a poll that started before
      // the mutation: queue a fresh request behind it instead.
      return force ? entry.inflight.then(() => this.fetchNow(path, entry, true)) : entry.inflight;
    }
    entry.inflight = (async () => {
      try {
        const data = await apiFetch(path);
        if (this.enabled) entry.snapshot = { data, error: null, loaded: true };
      } catch (err) {
        if (this.enabled) {
          const error = err instanceof ApiError ? err : new ApiError(0, String((err as Error)?.message || err));
          entry.snapshot = { ...entry.snapshot, error, loaded: true };
        }
      } finally {
        entry.inflight = null;
        entry.listeners.forEach((l) => l());
      }
    })();
    return entry.inflight;
  }
}

// ------------------------------------------------------------------------------
// Context
// ------------------------------------------------------------------------------

interface GottiDataContextValue {
  ready: boolean; // session restored from storage (client mounted)
  session: AuthSession | null;
  logout: () => void;
  subAccounts: SubAccount[];
  subAccountsLoaded: boolean;
  subAccountsError: ApiError | null;
  transactions: TransactionRecord[];
  activeSubAccountId: string;
  activeSubAccount: SubAccount | null;
  setActiveSubAccountId: (id: string) => void;
  /** Re-fetch sub-accounts, ledger and every per-sub-account resource right now. */
  refreshAccountData: () => Promise<void>;
}

const PollRegistryContext = createContext<PollRegistry | null>(null);
const GottiDataContext = createContext<GottiDataContextValue | null>(null);

function useRegistry(): PollRegistry {
  const registry = useContext(PollRegistryContext);
  if (!registry) throw new Error("usePolledApi must be used inside <GottiDataProvider>");
  return registry;
}

export function useGottiData(): GottiDataContextValue {
  const ctx = useContext(GottiDataContext);
  if (!ctx) throw new Error("useGottiData must be used inside <GottiDataProvider>");
  return ctx;
}

/**
 * Subscribe to a backend resource polled by the shared registry.
 * Pass `null` to unsubscribe (e.g. while the id it depends on is unknown).
 */
export function usePolledApi<T>(path: string | null, intervalMs: number = DEFAULT_POLL_MS) {
  const registry = useRegistry();
  const subscribe = useCallback(
    (listener: () => void) => (path ? registry.subscribe(path, intervalMs, listener) : () => {}),
    [registry, path, intervalMs]
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => registry.getSnapshot(path),
    () => EMPTY_SNAPSHOT
  ) as Snapshot<T>;
  const refresh = useCallback(() => (path ? registry.refresh((p) => p === path) : Promise.resolve()), [registry, path]);
  return { ...snapshot, refresh };
}

/** Active sub-account (null while loading or when the user has none). */
export function useActiveSubAccount(): SubAccount | null {
  return useGottiData().activeSubAccount;
}

/** Redirects to /login once we know there is no session. Returns true when the page may render. */
export function useRequireAuth(): boolean {
  const { ready, session } = useGottiData();
  const router = useRouter();
  useEffect(() => {
    if (ready && !session) router.replace("/login");
  }, [ready, session, router]);
  return ready && !!session;
}

export function GottiDataProvider({ children }: { children: React.ReactNode }) {
  const registryRef = useRef<PollRegistry | null>(null);
  if (!registryRef.current) registryRef.current = new PollRegistry();
  const registry = registryRef.current;

  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);

  // Restore the session and follow login/logout (this tab via AUTH_CHANGED_EVENT, other tabs via "storage").
  useEffect(() => {
    const sync = () => setSession(getSession());
    sync();
    setReady(true);
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Polling runs only while logged in.
  const token = session?.accessToken || null;
  useEffect(() => {
    registry.setEnabled(!!token);
  }, [registry, token]);

  // Refresh immediately when the tab becomes visible again; stop everything on unmount.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) void registry.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      registry.stopAll();
    };
  }, [registry]);

  const logout = useCallback(() => {
    registry.setEnabled(false);
    clearSession();
  }, [registry]);

  return (
    <PollRegistryContext.Provider value={registry}>
      <AccountDataLayer ready={ready} session={session} logout={logout} registry={registry}>
        {children}
      </AccountDataLayer>
    </PollRegistryContext.Provider>
  );
}

/** Polls the user's sub-accounts + ledger through the shared registry and provides them. */
function AccountDataLayer({
  ready,
  session,
  logout,
  registry,
  children,
}: {
  ready: boolean;
  session: AuthSession | null;
  logout: () => void;
  registry: PollRegistry;
  children: React.ReactNode;
}) {
  const loggedIn = !!session;
  const subs = usePolledApi<SubAccount[]>(loggedIn ? SUB_ACCOUNTS_PATH() : null);
  const txs = usePolledApi<TransactionRecord[]>(loggedIn ? TRANSACTIONS_PATH() : null);
  const [preferredActiveId, setPreferredActiveId] = useState<string>("");

  useEffect(() => {
    setPreferredActiveId(getStoredActiveSubAccountId());
  }, [session]);

  const subAccounts = useMemo(() => normalizeSubAccounts(subs.data), [subs.data]);
  const transactions = useMemo(() => (Array.isArray(txs.data) ? txs.data : []), [txs.data]);

  const activeSubAccount = useMemo(() => {
    if (subAccounts.length === 0) return null;
    return (
      subAccounts.find((a) => a.id === preferredActiveId) ||
      subAccounts.find((a) => a.id === session?.user?.activeSubAccountId) ||
      subAccounts[0]
    );
  }, [subAccounts, preferredActiveId, session]);

  const setActiveSubAccountId = useCallback((id: string) => {
    storeActiveSubAccountId(id);
    setPreferredActiveId(id);
  }, []);

  const refreshAccountData = useCallback(() => {
    const subsPath = SUB_ACCOUNTS_PATH();
    const txPath = TRANSACTIONS_PATH();
    return registry.refresh((p) => p === txPath || p === subsPath || p.startsWith(`${subsPath}/`));
  }, [registry]);

  const value = useMemo<GottiDataContextValue>(
    () => ({
      ready,
      session,
      logout,
      subAccounts,
      subAccountsLoaded: subs.loaded,
      subAccountsError: subs.error,
      transactions,
      activeSubAccountId: activeSubAccount?.id || "",
      activeSubAccount,
      setActiveSubAccountId,
      refreshAccountData,
    }),
    [ready, session, logout, subAccounts, subs.loaded, subs.error, transactions, activeSubAccount, setActiveSubAccountId, refreshAccountData]
  );

  return <GottiDataContext.Provider value={value}>{children}</GottiDataContext.Provider>;
}
