import { describe, expect, it } from 'vitest';
import { markPacked, reportPhysicalHandover, requestStepException, startJob, submitEvidence, submitStepProof } from '@/domain/vendorService';
import { distanceMeters, evaluateLocation, offsetMeters, stepPhase } from '@/domain/verification';
import { buildWorkflow } from '@/domain/workflows';
import { selectJob } from '@/domain/selectors';
import { OPS, cancelOrReassign, opsDecideStepException, opsReviewEvidence, opsReviewStepEvidence, setCaptureSimulation } from '@/mock/ops';
import { SCENARIOS } from '@/mock/scenarios';
import { T, annexeFor } from '@/mock/fixtures';
import { forStorage } from '@/mock/store';
import type { StepVerification, World } from '@/domain/types';
import { cap, capNoPhotos, must, photos, req, scenario } from './helpers';

const RAVI = 'v-ravi';
const jobOf = (w: World, ref: string) => w.jobs.find((j) => j.ref === ref)!;
const office = T.AV2041.packet.officeLocation;
const V: StepVerification = {
  photo: { required: true, min: 1, max: 1, subject: 'office_entrance', tips: [] },
  location: { required: true, expected: office, toleranceM: 150, maxAccuracyM: 100, maxReadingAgeSec: 120 },
};
const AT = '2026-12-02T04:00:00.000Z';
const reading = (northM: number, accuracyM = 10, readAt = AT) => ({ reading: { ...offsetMeters(office, northM, 0), accuracyM, readAt } });

function started(id = 'proof_mismatch', ref = 'AV-2041') {
  const w = scenario(id);
  return { w, id: jobOf(w, ref).id };
}

describe('location verification (pure)', () => {
  it('computes distance in metres', () => {
    expect(Math.round(distanceMeters(office, offsetMeters(office, 1000, 0)))).toBe(1000);
  });

  it('returns every distinct outcome and never defaults to success', () => {
    expect(evaluateLocation(V, reading(40), AT).outcome).toBe('matched');
    expect(evaluateLocation(V, reading(2400), AT).outcome).toBe('mismatch');
    expect(evaluateLocation(V, reading(40, 450), AT).outcome).toBe('poor_accuracy');
    expect(evaluateLocation(V, reading(40, 10, '2026-12-02T04:10:00.000Z'), AT).outcome).toBe('stale');
    expect(evaluateLocation(V, { failure: 'denied' }, AT).outcome).toBe('denied');
    expect(evaluateLocation(V, { failure: 'unavailable' }, AT).outcome).toBe('unavailable');
    expect(evaluateLocation(V, { failure: 'timeout' }, AT).outcome).toBe('timeout');
    expect(evaluateLocation(V, undefined, AT).outcome).toBe('unavailable');
    const noExpected = { ...V, location: { ...V.location, expected: undefined } };
    expect(evaluateLocation(noExpected, reading(5000), AT).outcome).toBe('not_configured');
  });
});

describe('configurable workflows', () => {
  it('differs by service type and never asks Arth/system steps for vendor photos', () => {
    const cc = buildWorkflow('certified_copy', T.AV2041.packet).map((s) => s.id);
    const fee = buildWorkflow('fee_payment', T.AV2032.packet).map((s) => s.id);
    expect(cc).toEqual(['visit_office', 'collect_document', 'add_proof', 'send_review', 'hand_over']);
    expect(fee).toEqual(['visit_office', 'add_proof', 'send_review']);
    for (const s of [...buildWorkflow('certified_copy', T.AV2041.packet), ...buildWorkflow('fee_payment', T.AV2032.packet)]) {
      if (s.actor !== 'vendor') expect(s.verification).toBeUndefined();
      // Every vendor field milestone requires camera AND location proof.
      else expect(s.verification?.photo.required && s.verification.location.required).toBe(true);
    }
    // Fee receipt must be photographed AT the office; certified-copy pages may be photographed anywhere.
    expect(buildWorkflow('fee_payment', T.AV2032.packet).find((s) => s.id === 'add_proof')!.verification!.location.expected).toBeDefined();
    expect(buildWorkflow('certified_copy', T.AV2041.packet).find((s) => s.id === 'add_proof')!.verification!.location.expected).toBeUndefined();
  });

  it('every demo scenario builds from real domain commands', () => {
    for (const s of SCENARIOS) expect(() => s.build()).not.toThrow();
  });
});

describe('step proof submission', () => {
  it('records matched arrival proof with the full evidence record and completes the step', () => {
    const { w, id } = started();
    const w2 = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: 'k-1' }));
    const job = jobOf(w2, 'AV-2041');
    const rec = job.stepEvidence[0];
    expect(job.steps.find((s) => s.id === 'visit_office')!.doneAt).toBeDefined();
    expect(rec).toMatchObject({
      jobId: id,
      assignmentId: job.assignmentId,
      stepId: 'visit_office',
      vendorId: RAVI,
      version: 1,
      captureMode: 'simulation',
      clientSubmissionId: 'k-1',
      review: { status: 'not_required' },
    });
    expect(rec.location.outcome).toBe('matched');
    expect(rec.location.expected?.id).toBe(office.id);
    expect(rec.location.distanceM).toBeLessThanOrEqual(150);
    expect(rec.receivedAt).toBe(w2.clock);
    expect(rec.photos).toHaveLength(1);
  });

  it('mismatch, poor accuracy, denied, unavailable and timeout never silently succeed', () => {
    const { w, id } = started();
    for (const location of ['mismatch', 'poor_accuracy', 'denied', 'unavailable', 'timeout'] as const) {
      const r = submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office', { location }), requestId: req() });
      expect(r.ok, location).toBe(false);
      if (!r.ok) expect(r.code).toBe('proof_required');
    }
    expect(jobOf(w, 'AV-2041').stepEvidence).toHaveLength(0);
  });

  it('refuses a missing photo, gallery/file-picker photos and seed samples', () => {
    const { w, id } = started();
    const c = cap(w, id, 'visit_office');
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: { ...c, photos: [] }, requestId: req() }).ok).toBe(false);
    for (const source of ['device', 'sample'] as const) {
      const r = submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: { ...c, photos: [{ ...c.photos[0], source }] }, requestId: req() });
      expect(r.ok, source).toBe(false);
    }
    // Real and simulated captures are never mixed.
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: { ...c, mode: 'device' }, requestId: req() }).ok).toBe(false);
  });

  it('simulated proof is refused once simulation mode is off', () => {
    const { w, id } = started();
    const off = must(setCaptureSimulation(w, OPS, { enabled: false }));
    const r = submitStepProof(off, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('forbidden');
  });

  it('a retried submission (same key) creates no duplicate proof; a second submission is refused', () => {
    const { w, id } = started();
    const c = cap(w, id, 'visit_office');
    const w2 = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: c, requestId: 'same' }));
    const w3 = must(submitStepProof(w2, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: c, requestId: 'same' }));
    expect(jobOf(w3, 'AV-2041').stepEvidence).toHaveLength(1);
    const again = submitStepProof(w3, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: c, requestId: 'other' });
    expect(again.ok).toBe(false);
  });

  it('enforces prerequisites: no collection before arrival, no pages before collection', () => {
    const { w, id } = started();
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() }).ok).toBe(false);
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }).ok).toBe(false);
  });

  it('document pages need a location reading too, and must be live captures', () => {
    let w = scenario('proof_qc');
    const id = jobOf(w, 'AV-2041').id;
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: false, reason: 'Page 2 is blurry. Please upload a clearer photo.' }));
    const denied = { ...capNoPhotos(w, id), location: { failure: 'denied' as const } };
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: denied, requestId: req() }).ok).toBe(false);
    const gallery = photos(2).map((p) => ({ ...p, source: 'device' as const }));
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: gallery, acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }).ok).toBe(false);
  });

  it('QC rejection keeps the original proof; the resubmission is a new linked version', () => {
    let w = scenario('proof_qc');
    const id = jobOf(w, 'AV-2041').id;
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: false, reason: 'Page 2 is blurry. Please upload a clearer photo.' }));
    w = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2, 'v2'), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }));
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: true }));
    const recs = jobOf(w, 'AV-2041').stepEvidence.filter((e) => e.stepId === 'add_proof');
    expect(recs.map((r) => [r.version, r.review.status])).toEqual([
      [1, 'changes_requested'],
      [2, 'approved'],
    ]);
    expect(recs[0].review.remarks).toMatch(/blurry/);
    expect(recs[1].supersedes).toBe(recs[0].id);
    expect(jobOf(w, 'AV-2041').status).toBe('qc_approved');
  });

  it('cancelled or reassigned work cannot receive new proof, and revoked records are hidden', () => {
    const { w, id } = started();
    for (const mode of ['cancel', 'reassign'] as const) {
      const w2 = must(cancelOrReassign(w, OPS, { jobId: id, mode }));
      const r = submitStepProof(w2, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('forbidden');
      expect(selectJob(w2, RAVI, id)!.stepEvidence).toEqual([]);
    }
  });

  it('handover needs its own camera + location proof', () => {
    let w = scenario('handover');
    const id = jobOf(w, 'AV-2041').id;
    w = must(markPacked(w, { jobId: id, vendorId: RAVI, requestId: req() }));
    const denied = { ...cap(w, id, 'hand_over'), location: { failure: 'denied' as const } };
    expect(reportPhysicalHandover(w, { jobId: id, vendorId: RAVI, method: 'dropoff', capture: denied, requestId: req() }).ok).toBe(false);
    w = must(reportPhysicalHandover(w, { jobId: id, vendorId: RAVI, method: 'dropoff', capture: cap(w, id, 'hand_over'), requestId: req() }));
    const rec = jobOf(w, 'AV-2041').stepEvidence.find((e) => e.stepId === 'hand_over')!;
    expect(rec.location.outcome).toBe('not_configured');
  });
});

describe('Arth-authorised exceptions', () => {
  it('photography restriction: photo stays required until Arth approves; then location-only proof is recorded with the exception', () => {
    let w = scenario('proof_restricted');
    const id = jobOf(w, 'AV-2038').id;
    const r = must(requestStepException(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', code: 'photography_prohibited', note: 'Sign says no photos', requestId: req() }));
    w = r;
    const exId = jobOf(w, 'AV-2038').stepExceptions[0].id;
    const job = jobOf(w, 'AV-2038');
    expect(stepPhase(job, job.steps.find((s) => s.id === 'collect_document')!)).toBe('blocked');
    const locOnly = { ...cap(w, id, 'collect_document'), photos: [] };
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: locOnly, requestId: req() }).ok).toBe(false);

    w = must(opsDecideStepException(w, OPS, { jobId: id, exceptionId: exId, approve: true }));
    // Location is still required after the photo is waived.
    const noLoc = { ...locOnly, location: { failure: 'denied' as const } };
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: noLoc, requestId: req() }).ok).toBe(false);
    w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() }));
    const rec = jobOf(w, 'AV-2038').stepEvidence.find((e) => e.stepId === 'collect_document')!;
    expect(rec.photos).toHaveLength(0);
    expect(rec.exceptionId).toBe(exId);
    const ex = jobOf(w, 'AV-2038').stepExceptions[0];
    expect(ex.history.map((h) => h.by)).toEqual(['vendor', 'arth']);
    expect(ex.waives).toEqual(['photo']);
  });

  it('declined exception changes nothing; reasons are limited per step', () => {
    let w = scenario('proof_restricted');
    const id = jobOf(w, 'AV-2038').id;
    expect(requestStepException(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', code: 'wrong_office', note: '', requestId: req() }).ok).toBe(false);
    w = must(requestStepException(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', code: 'camera_not_working', note: '', requestId: req() }));
    const exId = jobOf(w, 'AV-2038').stepExceptions[0].id;
    w = must(opsDecideStepException(w, OPS, { jobId: id, exceptionId: exId, approve: false }));
    const locOnly = { ...cap(w, id, 'collect_document'), photos: [] };
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: locOnly, requestId: req() }).ok).toBe(false);
  });

  it('approved alternate office: proof is checked against the new place', () => {
    let w = scenario('proof_mismatch');
    const id = jobOf(w, 'AV-2041').id;
    w = must(requestStepException(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', code: 'wrong_office', note: '', requestId: req() }));
    const exId = jobOf(w, 'AV-2041').stepExceptions[0].id;
    expect(opsDecideStepException(w, OPS, { jobId: id, exceptionId: exId, approve: true }).ok).toBe(false); // needs the place
    const alt = annexeFor(office);
    w = must(opsDecideStepException(w, OPS, { jobId: id, exceptionId: exId, approve: true, alternateLocation: alt }));
    const atOriginal = { ...cap(w, id, 'visit_office'), location: reading(30) };
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: atOriginal, requestId: req() }).ok).toBe(false);
    w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() }));
    expect(jobOf(w, 'AV-2041').stepEvidence[0].location.expected?.id).toBe(alt.id);
  });

  it('vendors cannot decide their own exceptions or step reviews', () => {
    let w = scenario('proof_restricted');
    const id = jobOf(w, 'AV-2038').id;
    w = must(requestStepException(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', code: 'photography_prohibited', note: '', requestId: req() }));
    const r = opsDecideStepException(w, { role: 'vendor', vendorId: RAVI }, { jobId: id, exceptionId: jobOf(w, 'AV-2038').stepExceptions[0].id, approve: true });
    expect(r.ok).toBe(false);
  });
});

describe('approval gate (configured per step)', () => {
  it('blocks later steps until Arth approves; a rejection keeps the original record', () => {
    let w = scenario('proof_mismatch');
    w = must(setCaptureSimulation(w, OPS, { location: 'match' }));
    const job0 = jobOf(w, 'AV-2041');
    job0.steps.find((s) => s.id === 'visit_office')!.arthApprovalRequired = true;
    const id = job0.id;
    w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() }));
    const rec1 = jobOf(w, 'AV-2041').stepEvidence[0];
    expect(rec1.review.status).toBe('pending');
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() }).ok).toBe(false);

    w = must(opsReviewStepEvidence(w, OPS, { jobId: id, evidenceId: rec1.id, approve: false, remarks: 'Name board not visible.' }));
    expect(stepPhase(jobOf(w, 'AV-2041'), jobOf(w, 'AV-2041').steps[0])).toBe('changes_requested');
    w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() }));
    const recs = jobOf(w, 'AV-2041').stepEvidence;
    expect(recs.map((r) => r.review.status)).toEqual(['changes_requested', 'pending']);
    w = must(opsReviewStepEvidence(w, OPS, { jobId: id, evidenceId: recs[1].id, approve: true }));
    w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() }));
    expect(jobOf(w, 'AV-2041').steps.find((s) => s.id === 'collect_document')!.doneAt).toBeDefined();
  });
});

describe('browser storage', () => {
  it('never writes real-device coordinates to localStorage', () => {
    const { w, id } = started();
    const c = cap(w, id, 'visit_office');
    const w2 = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: c, requestId: req() }));
    // Pretend the record came from a real device.
    jobOf(w2, 'AV-2041').stepEvidence[0].captureMode = 'device';
    const stored = JSON.stringify(forStorage(w2));
    expect(stored).not.toContain(String(c.location!.reading!.lat));
    expect(jobOf(w2, 'AV-2041').stepEvidence[0].location.reading).toBeDefined(); // in-memory copy untouched
    const parsed = JSON.parse(stored) as World;
    expect(jobOf(parsed, 'AV-2041').stepEvidence[0].location.readingRedacted).toBe(true);
  });

  it('starting a job does not create proof', () => {
    const w = scenario('assigned');
    const id = jobOf(w, 'AV-2041').id;
    const w2 = must(startJob(w, { jobId: id, vendorId: RAVI, requestId: req() }));
    expect(jobOf(w2, 'AV-2041').stepEvidence).toEqual([]);
  });
});
