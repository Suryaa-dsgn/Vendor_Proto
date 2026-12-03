import type { World } from '@/domain/types';
import { DEFAULT_SCENARIO, buildScenario } from './scenarios';
import { clearAllPreviews } from './previews';

const STORAGE_KEY = 'arth-vendor-prototype:demo-state:v3';
const OLD_KEYS = ['arth-vendor-prototype:demo-state:v1', 'arth-vendor-prototype:demo-state:v2'];

/**
 * What may be written to localStorage. Real-device evidence keeps its verdict, distance and
 * accuracy for the demo, but the raw coordinates are dropped: browser storage is not a safe
 * place for a person's location. (Photos are never persisted: they are in-memory object URLs.)
 */
export function forStorage(w: World): World {
  if (!w.jobs.some((j) => j.stepEvidence.some((e) => e.captureMode === 'device' && e.location.reading))) return w;
  const copy = structuredClone(w);
  for (const j of copy.jobs) {
    for (const e of j.stepEvidence) {
      if (e.captureMode === 'device' && e.location.reading) {
        delete e.location.reading;
        e.location.readingRedacted = true;
      }
    }
  }
  return copy;
}

/**
 * Tiny observable store holding the whole simulated world.
 * localStorage keeps only fictional demo state so a reload doesn't lose the demo.
 * Photo previews live in memory only and are never persisted.
 */
export class DemoStore {
  private world: World;
  private listeners = new Set<() => void>();
  latencyMs: number;
  /** Simulated minutes that pass with each vendor action. */
  tickMinutes: number;
  private flakyDropNext = true;
  private persist: boolean;

  constructor(opts: { initial?: World; latencyMs?: number; persist?: boolean; tickMinutes?: number } = {}) {
    this.persist = opts.persist ?? true;
    this.latencyMs = opts.latencyMs ?? 550;
    this.tickMinutes = opts.tickMinutes ?? 4;
    this.world = opts.initial ?? this.load() ?? buildScenario(DEFAULT_SCENARIO);
  }

  private load(): World | null {
    if (!this.persist || typeof localStorage === 'undefined') return null;
    try {
      for (const k of OLD_KEYS) localStorage.removeItem(k);
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const w = JSON.parse(raw) as World;
      return w.schema === 3 ? w : null;
    } catch {
      return null;
    }
  }

  getSnapshot = () => this.world;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  setWorld(w: World) {
    this.world = w;
    if (this.persist && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(forStorage(w)));
      } catch {
        /* storage full or blocked: demo continues in memory */
      }
    }
    this.listeners.forEach((l) => l());
  }

  loadScenario(id: string) {
    clearAllPreviews();
    this.flakyDropNext = true;
    const w = buildScenario(id);
    this.setWorld(w);
  }

  /** In 'flaky' mode every other request is applied but its acknowledgement is lost. */
  consumeFlakyDrop() {
    const drop = this.flakyDropNext;
    this.flakyDropNext = !this.flakyDropNext;
    return drop;
  }
}
