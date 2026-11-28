import * as React from 'react';
import { DemoStore } from '@/mock/store';
import { createVendorApi, type VendorApi } from '@/mock/server';
import type { World } from '@/domain/types';

interface Ctx {
  store: DemoStore;
  api: VendorApi;
}

const StoreCtx = React.createContext<Ctx | null>(null);

export function StoreProvider({ store, children }: { store: DemoStore; children: React.ReactNode }) {
  const value = React.useMemo(() => ({ store, api: createVendorApi(store) }), [store]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

function useCtx() {
  const c = React.useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

export function useWorld<T = World>(select?: (w: World) => T): T {
  const { store } = useCtx();
  const w = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return select ? select(w) : (w as unknown as T);
}

/** The signed-in (simulated session) vendor. */
export const useVendorId = () => useWorld((w) => w.activeVendorId);
export const useClock = () => useWorld((w) => w.clock);
export const useApi = () => useCtx().api;
export const useStore = () => useCtx().store;

/** Effective connectivity: simulated network OR the real browser being offline. */
export function useConnection() {
  const simulated = useWorld((w) => w.network);
  const [browserOnline, setOnline] = React.useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  React.useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return { offline: simulated === 'offline' || !browserOnline, flaky: simulated === 'flaky' };
}
