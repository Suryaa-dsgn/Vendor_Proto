import type { EvidenceFileMeta, Result, World } from '@/domain/types';
import { buildScenario } from '@/mock/scenarios';

export function must<T>(r: Result<T>): World {
  if (!r.ok) throw new Error(`Expected ok, got ${r.code}: ${r.message}`);
  return r.world;
}

export function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`Expected ok, got ${r.code}: ${r.message}`);
  return r.value;
}

export const scenario = (id: string) => buildScenario(id);

let n = 0;
export const req = () => `t-${++n}`;

export const photos = (count: number, tag = 'x'): EvidenceFileMeta[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${tag}-${i}`,
    name: `p${i + 1}.jpg`,
    type: 'image/jpeg',
    sizeBytes: 900_000,
    source: 'device' as const,
  }));
