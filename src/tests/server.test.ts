import { describe, expect, it } from 'vitest';
import { DemoStore } from '@/mock/store';
import { NetworkError, createVendorApi } from '@/mock/server';
import { scenario } from './helpers';

describe('mock server adapter', () => {
  it('E06: offline requests fail without changing state', async () => {
    const store = new DemoStore({ initial: scenario('offline'), latencyMs: 0, persist: false });
    const api = createVendorApi(store);
    const before = store.getSnapshot();
    const offer = before.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    await expect(api.respondToOffer('k1', offer.id, true)).rejects.toBeInstanceOf(NetworkError);
    expect(store.getSnapshot()).toBe(before);
  });

  it('E05: flaky ack-lost then retry with the same key records exactly one response', async () => {
    const w = scenario('fresh_offer');
    w.network = 'flaky';
    const store = new DemoStore({ initial: w, latencyMs: 0, persist: false });
    const api = createVendorApi(store);
    const offer = w.offers.find((o) => o.recipientVendorId === 'v-ravi')!;
    await expect(api.respondToOffer('same-key', offer.id, true)).rejects.toBeInstanceOf(NetworkError);
    // Server applied it even though the client never heard back.
    expect(store.getSnapshot().offers.find((o) => o.id === offer.id)!.status).toBe('interested');
    await api.respondToOffer('same-key', offer.id, true);
    const n = store.getSnapshot().notifications.filter((x) => x.kind === 'response_received');
    expect(n).toHaveLength(1);
  });

  it('identity comes from the session, not the caller', async () => {
    const store = new DemoStore({ initial: scenario('fresh_offer'), latencyMs: 0, persist: false });
    const api = createVendorApi(store);
    const meera = store.getSnapshot().offers.find((o) => o.recipientVendorId === 'v-meera')!;
    await expect(api.respondToOffer('k', meera.id, true)).rejects.toMatchObject({ code: 'not_found' });
  });
});
