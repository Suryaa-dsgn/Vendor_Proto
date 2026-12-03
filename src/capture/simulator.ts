/**
 * SIMULATION MODE (clearly labelled in the UI). For stakeholder demos and automated tests only.
 * Produces fake photos and fake location readings from the demo settings. It never touches the
 * real camera or GPS, and records it creates are marked captureMode 'simulation'.
 * The vendor app only uses it when demo controls are enabled AND the demo panel turned it on.
 */
import { offsetMeters } from '@/domain/verification';
import type { CaptureSimulation, EvidenceFileMeta, RawLocationResult, StepVerification } from '@/domain/types';

/** Fictional fallback point (open ocean near 0°, 0°) when a step has no expected location. */
const FALLBACK = { lat: 0.04, lng: 0.07 };

let seq = 0;
export function simulatedPhoto(label: string, at: string): EvidenceFileMeta {
  seq += 1;
  return {
    id: `sim-${Date.now().toString(36)}-${seq}`,
    name: `simulated-${seq}.jpg`,
    type: 'image/jpeg',
    sizeBytes: 1_180_000 + (seq % 7) * 37_000,
    source: 'simulated',
    label,
    capturedAt: at,
    width: 1600,
    height: 1200,
  };
}

export function simulatedLocation(sim: CaptureSimulation, v: StepVerification, at: string): RawLocationResult {
  const base = v.location.expected ?? FALLBACK;
  switch (sim.location) {
    case 'denied':
    case 'unavailable':
    case 'timeout':
      return { failure: sim.location };
    case 'match': {
      const p = offsetMeters(base, 28, 19);
      return { reading: { ...p, accuracyM: 12, readAt: at } };
    }
    case 'mismatch': {
      const p = offsetMeters(base, 2150, 940);
      return { reading: { ...p, accuracyM: 14, readAt: at } };
    }
    case 'poor_accuracy': {
      const p = offsetMeters(base, 40, -25);
      return { reading: { ...p, accuracyM: 420, readAt: at } };
    }
  }
}
