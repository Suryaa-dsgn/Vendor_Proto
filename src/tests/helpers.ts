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
    source: 'simulated' as const,
  }));

// ---- Field proof helpers --------------------------------------------------------
import { effectiveVerification } from '@/domain/verification';
import { simulatedLocation, simulatedPhoto } from '@/capture/simulator';
import type { CaptureSimulation, ProofCapture, StepId } from '@/domain/types';

/** A simulated capture for a step, as the labelled demo camera would produce it. */
export function cap(w: World, jobId: string, stepId: StepId, opts: { photos?: number; location?: CaptureSimulation['location'] } = {}): ProofCapture {
  const job = w.jobs.find((j) => j.id === jobId)!;
  const eff = effectiveVerification(job, job.steps.find((s) => s.id === stepId)!)!;
  const n = eff.v.photo.required ? (opts.photos ?? Math.max(1, eff.v.photo.min)) : 0;
  return {
    mode: 'simulation',
    photos: Array.from({ length: n }, (_, i) => simulatedPhoto(`Page ${i + 1}`, w.clock)),
    photoCapturedAt: w.clock,
    location: eff.v.location.required ? simulatedLocation({ enabled: true, camera: 'ok', location: opts.location ?? 'match' }, eff.v, w.clock) : undefined,
  };
}

/** Capture without photos, for submitEvidence (which takes files separately). */
export const capNoPhotos = (w: World, jobId: string, stepId: StepId = 'add_proof') => {
  const { photos: _photos, ...rest } = cap(w, jobId, stepId);
  void _photos;
  return rest;
};
