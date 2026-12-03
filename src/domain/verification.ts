/**
 * Step-level field verification rules. Pure functions only.
 *
 * IMPORTANT: this runs in the browser in the prototype. Production must re-run
 * the same checks on the server against server-received data. A browser camera
 * and the Geolocation API can be spoofed; nothing here is tamper-proof.
 */
import type {
  ExceptionCode,
  LocationCheck,
  LocationOutcome,
  ProofCapture,
  RawLocationResult,
  StepEvidence,
  StepException,
  StepId,
  StepVerification,
  VendorJob,
  WorkStep,
} from './types';

const EARTH_RADIUS_M = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Moves a point by metres north/east. Used only by the labelled simulator. */
export function offsetMeters(p: { lat: number; lng: number }, northM: number, eastM: number) {
  const lat = p.lat + (northM / EARTH_RADIUS_M) * (180 / Math.PI);
  const lng = p.lng + (eastM / (EARTH_RADIUS_M * Math.cos(rad(p.lat)))) * (180 / Math.PI);
  return { lat, lng };
}

/** What Arth waives when it approves each exception type. */
export const EXCEPTION_WAIVES: Record<ExceptionCode, ('photo' | 'location')[]> = {
  photography_prohibited: ['photo'],
  camera_not_working: ['photo'],
  location_not_working: ['location'],
  // Approval sets an alternate expected place instead of waiving anything.
  wrong_office: [],
};

export function approvedExceptions(job: VendorJob, stepId: StepId): StepException[] {
  return job.stepExceptions.filter((e) => e.stepId === stepId && e.status === 'approved');
}

export function openException(job: VendorJob, stepId: StepId): StepException | undefined {
  return job.stepExceptions.find((e) => e.stepId === stepId && e.status === 'requested');
}

/**
 * The step's configured verification after applying Arth-approved exceptions.
 * Returns which exception (if any) changed the rules, so the evidence can point to it.
 */
export function effectiveVerification(job: VendorJob, step: WorkStep): { v: StepVerification; exceptionId?: string; waived: ('photo' | 'location')[] } | undefined {
  if (!step.verification) return undefined;
  const v: StepVerification = structuredClone(step.verification);
  const waived = new Set<'photo' | 'location'>();
  let exceptionId: string | undefined;
  for (const e of approvedExceptions(job, step.id)) {
    exceptionId = e.id;
    for (const w of e.waives) waived.add(w);
    if (e.alternateLocation) v.location.expected = e.alternateLocation;
  }
  if (waived.has('photo')) v.photo = { ...v.photo, required: false, min: 0 };
  if (waived.has('location')) v.location = { ...v.location, required: false };
  return { v, exceptionId, waived: [...waived] };
}

/**
 * Evaluates one location reading against the step rules.
 * Order matters: a failure to read beats everything; then freshness, then accuracy, then distance.
 */
export function evaluateLocation(
  v: StepVerification,
  raw: RawLocationResult | undefined,
  photoCapturedAt: string | undefined,
  opts: { waived?: boolean } = {},
): LocationCheck {
  const L = v.location;
  const expected = L.expected
    ? { id: L.expected.id, label: L.expected.label, lat: L.expected.lat, lng: L.expected.lng, toleranceM: L.toleranceM }
    : undefined;
  const base = { maxAccuracyM: L.maxAccuracyM, expected };
  if (!L.required && !raw) return { ...base, outcome: opts.waived ? 'waived' : 'not_required' };
  if (!raw || (!raw.reading && !raw.failure)) return { ...base, outcome: 'unavailable' };
  if (raw.failure) return { ...base, outcome: !L.required && opts.waived ? 'waived' : raw.failure };
  const reading = raw.reading!;
  if (!L.required && opts.waived) return { ...base, outcome: 'waived', reading };
  if (photoCapturedAt) {
    const gapSec = Math.abs(new Date(reading.readAt).getTime() - new Date(photoCapturedAt).getTime()) / 1000;
    if (gapSec > L.maxReadingAgeSec) return { ...base, outcome: 'stale', reading };
  }
  if (!expected) return { ...base, outcome: 'not_configured', reading };
  const distanceM = Math.round(distanceMeters(reading, expected));
  if (reading.accuracyM > L.maxAccuracyM) return { ...base, outcome: 'poor_accuracy', reading, distanceM };
  return { ...base, outcome: distanceM <= L.toleranceM ? 'matched' : 'mismatch', reading, distanceM };
}

/** Outcomes that allow a proof submission for a step whose location is required. */
const ACCEPTED: LocationOutcome[] = ['matched', 'not_configured', 'not_required', 'waived'];
export const locationAccepted = (c: LocationCheck) => ACCEPTED.includes(c.outcome);

/** Cameras this app accepts as proof. Gallery/file-picker photos ('device') and seed samples are refused. */
export const isLiveCapture = (src: string) => src === 'camera' || src === 'simulated';

/** Validates a capture against the effective rules. Returns a vendor-facing reason or null. */
export function validateCapture(v: StepVerification, capture: ProofCapture, check: LocationCheck, opts: { keptIds?: Set<string> } = {}): string | null {
  const P = v.photo;
  const photos = capture.photos;
  if (P.required && photos.length < P.min) {
    return P.min === 1 ? 'Take the photo first.' : `Take all ${P.min} photos first (${photos.length} of ${P.min} taken).`;
  }
  if (photos.length > Math.max(P.max, P.min)) return `You can send up to ${P.max} photos for this step.`;
  for (const p of photos) {
    if (opts.keptIds?.has(p.id)) continue;
    if (!isLiveCapture(p.source)) return 'Photos must be taken with the camera in this app. Gallery photos are not accepted.';
    if (capture.mode === 'device' && p.source !== 'camera') return 'This photo was not taken with the camera.';
    if (capture.mode === 'simulation' && p.source !== 'simulated') return 'Real and simulated photos cannot be mixed.';
  }
  if (v.location.required && !locationAccepted(check)) return LOCATION_BLOCK_REASON[check.outcome] ?? 'Location could not be confirmed.';
  return null;
}

export const LOCATION_BLOCK_REASON: Partial<Record<LocationOutcome, string>> = {
  mismatch: 'Your location does not match the office for this step.',
  poor_accuracy: 'Your location is not accurate enough yet.',
  stale: 'The location reading is too old for this photo. Take the photo again.',
  unavailable: 'Your location could not be found.',
  timeout: 'Finding your location took too long.',
  denied: 'Location permission is blocked.',
};

// ---- Step progress -------------------------------------------------------------

export const stepEvidence = (job: VendorJob, stepId: StepId) => job.stepEvidence.filter((e) => e.stepId === stepId);
export const latestEvidence = (job: VendorJob, stepId: StepId): StepEvidence | undefined => stepEvidence(job, stepId).at(-1);

/** A step counts as finished for prerequisites when done, and approved if Arth approval is configured. */
export function stepSatisfied(job: VendorJob, stepId: StepId): boolean {
  const s = job.steps.find((x) => x.id === stepId);
  if (!s) return true; // not part of this workflow
  if (!s.doneAt) return false;
  if (!s.arthApprovalRequired || !s.verification) return true;
  return latestEvidence(job, stepId)?.review.status === 'approved';
}

export function prerequisitesMet(job: VendorJob, step: WorkStep): { ok: true } | { ok: false; blocking: WorkStep } {
  for (const id of step.prerequisites) {
    if (!stepSatisfied(job, id)) {
      const blocking = job.steps.find((x) => x.id === id)!;
      return { ok: false, blocking };
    }
  }
  return { ok: true };
}

/** Field steps performed inside an in-progress job (document pages and handover have their own flows). */
export const IN_JOB_FIELD_STEPS: StepId[] = ['visit_office', 'collect_document'];

/**
 * Vendor-facing phase of one step. Deliberately small: the UI maps these to plain words,
 * and never shows them all as badges.
 */
export type StepPhase = 'upcoming' | 'current' | 'recorded' | 'awaiting_review' | 'approved' | 'changes_requested' | 'blocked';

export function stepPhase(job: VendorJob, step: WorkStep): StepPhase {
  const latest = latestEvidence(job, step.id);
  if (latest?.review.status === 'changes_requested') return openException(job, step.id) ? 'blocked' : 'changes_requested';
  if (latest?.review.status === 'pending') return 'awaiting_review';
  if (latest?.review.status === 'approved') return 'approved';
  if (step.doneAt) return 'recorded';
  if (step.actor !== 'vendor') return 'upcoming';
  if (!prerequisitesMet(job, step).ok) return 'upcoming';
  if (openException(job, step.id)) return 'blocked';
  return 'current';
}

/** The vendor's current in-job field step (arrival / collection), if any. */
export function currentFieldStep(job: VendorJob): WorkStep | undefined {
  if (job.status !== 'in_progress') return undefined;
  return job.steps.find((s) => IN_JOB_FIELD_STEPS.includes(s.id) && s.actor === 'vendor' && ['current', 'blocked', 'changes_requested'].includes(stepPhase(job, s)));
}
