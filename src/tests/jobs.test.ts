import { describe, expect, it } from 'vitest';
import {
  cantContinue,
  markPacked,
  markStep,
  raiseIssue,
  reportPhysicalHandover,
  respondToOffer,
  startJob,
  submitEvidence,
  submitStepProof,
} from '@/domain/vendorService';
import { groupJobs, selectJob, selectJobsForVendor } from '@/domain/selectors';
import {
  OPS,
  cancelOrReassign,
  closeRoundAndSelect,
  opsCompleteJob,
  opsConfirmPhysicalReceipt,
  opsDecideFee,
  opsReviewEvidence,
} from '@/mock/ops';
import type { Actor, World } from '@/domain/types';
import { cap, capNoPhotos, must, photos, req, scenario } from './helpers';

const RAVI = 'v-ravi';
const jobOf = (w: World, ref: string) => w.jobs.find((j) => j.ref === ref)!;

function inProgressCollected(ref = 'AV-2041') {
  let w = scenario('assigned');
  const id = jobOf(w, ref).id;
  w = must(startJob(w, { jobId: id, vendorId: RAVI, requestId: req() }));
  w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() }));
  w = must(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() }));
  return { w, id };
}

describe('job execution and permissions', () => {
  it('confirmation is required before any job action (no job exists for interest only)', () => {
    let w = scenario('fresh_offer');
    const offer = w.offers.find((o) => o.recipientVendorId === RAVI)!;
    w = must(respondToOffer(w, { offerId: offer.id, vendorId: RAVI, available: true, requestId: req() }));
    const r = startJob(w, { jobId: 'JB-anything', vendorId: RAVI, requestId: req() });
    expect(r.ok).toBe(false);
    expect(selectJobsForVendor(w, RAVI)).toHaveLength(0);
  });

  it('another vendor cannot act on or read a job they do not own', () => {
    const w = scenario('assigned');
    const id = jobOf(w, 'AV-2041').id;
    expect(startJob(w, { jobId: id, vendorId: 'v-meera', requestId: req() }).ok).toBe(false);
    expect(selectJob(w, 'v-meera', id)).toBeUndefined();
  });

  it('steps must be done in order and only while in progress', () => {
    let w = scenario('assigned');
    const id = jobOf(w, 'AV-2041').id;
    expect(submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', capture: cap(w, id, 'visit_office'), requestId: req() }).ok).toBe(false);
    w = must(startJob(w, { jobId: id, vendorId: RAVI, requestId: req() }));
    const outOfOrder = submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() });
    expect(outOfOrder.ok).toBe(false);
    // Proof steps can never be completed with a one-tap confirmation.
    const tap = markStep(w, { jobId: id, vendorId: RAVI, stepId: 'visit_office', requestId: req() });
    expect(tap.ok).toBe(false);
    if (!tap.ok) expect(tap.code).toBe('proof_required');
  });

  it('evidence submission never auto-approves or completes the job', () => {
    const { w, id } = inProgressCollected();
    const w2 = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }));
    const job = jobOf(w2, 'AV-2041');
    expect(job.status).toBe('evidence_submitted');
    expect(job.evidenceVersions[0].review).toBeUndefined();
  });

  it('validates page count, acknowledgement and duplicate submission', () => {
    const { w, id } = inProgressCollected();
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(1), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }).ok).toBe(false);
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: false, capture: capNoPhotos(w, id), requestId: req() }).ok).toBe(false);
    const bad = [{ ...photos(2)[0], type: 'application/pdf' }, photos(2)[1]];
    expect(submitEvidence(w, { jobId: id, vendorId: RAVI, files: bad, acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }).ok).toBe(false);
    const key = req();
    const w2 = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w, id), requestId: key }));
    const replay = must(submitEvidence(w2, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w2, id), requestId: key }));
    expect(jobOf(replay, 'AV-2041').evidenceVersions).toHaveLength(1);
    const again = submitEvidence(w2, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w2, id), requestId: req() });
    expect(again.ok).toBe(false);
  });

  it('E09/E15: rework loop versions evidence and survives two rejections before approval', () => {
    let w = scenario('qc_rework');
    const id = jobOf(w, 'AV-2035').id;
    expect(jobOf(w, 'AV-2035').status).toBe('changes_requested');
    w = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2, 'v2'), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }));
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: false, reason: 'Page 1 is missing. Please add a photo of every page.' }));
    expect(jobOf(w, 'AV-2035').status).toBe('changes_requested');
    w = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2, 'v3'), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }));
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: true }));
    const job = jobOf(w, 'AV-2035');
    expect(job.status).toBe('qc_approved');
    expect(job.evidenceVersions.map((v) => v.review?.decision)).toEqual(['rejected_with_reason', 'rejected_with_reason', 'approved']);
    expect(job.evidenceVersions[0].review?.reason).toMatch(/blurry/);
  });

  it('a rejection must carry a reason', () => {
    const { w, id } = inProgressCollected();
    const w2 = must(submitEvidence(w, { jobId: id, vendorId: RAVI, files: photos(2), acknowledged: true, capture: capNoPhotos(w, id), requestId: req() }));
    expect(opsReviewEvidence(w2, OPS, { jobId: id, approve: false, reason: ' ' }).ok).toBe(false);
  });

  it('vendor actor cannot invoke Ops approval, receipt, closeout or reassignment', () => {
    const w = scenario('handover');
    const id = jobOf(w, 'AV-2041').id;
    const vendor: Actor = { role: 'vendor', vendorId: RAVI };
    for (const r of [
      opsReviewEvidence(w, vendor, { jobId: id, approve: true }),
      opsConfirmPhysicalReceipt(w, vendor, id),
      opsCompleteJob(w, vendor, id),
      cancelOrReassign(w, vendor, { jobId: id, mode: 'cancel' }),
      closeRoundAndSelect(w, vendor, w.rounds[0].id),
    ]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('forbidden');
    }
  });

  it('E16: handover claim is not Arth receipt, and receipt is not completion', () => {
    let w = scenario('handover');
    const id = jobOf(w, 'AV-2041').id;
    expect(reportPhysicalHandover(w, { jobId: id, vendorId: RAVI, method: 'courier', capture: cap(w, id, 'hand_over'), requestId: req() }).ok).toBe(false);
    w = must(markPacked(w, { jobId: id, vendorId: RAVI, requestId: req() }));
    // Handover cannot be reported without its photo proof.
    expect(reportPhysicalHandover(w, { jobId: id, vendorId: RAVI, method: 'courier', capture: { ...cap(w, id, 'hand_over'), photos: [] }, requestId: req() }).ok).toBe(false);
    w = must(reportPhysicalHandover(w, { jobId: id, vendorId: RAVI, method: 'courier', courierRef: 'DC-1', capture: cap(w, id, 'hand_over'), requestId: req() }));
    let job = jobOf(w, 'AV-2041');
    expect(job.status).toBe('handed_to_arth');
    expect(job.handover?.status).toBe('in_transit');
    expect(job.handover?.receivedAt).toBeUndefined();
    expect(opsCompleteJob(w, OPS, id).ok).toBe(false);
    w = must(opsConfirmPhysicalReceipt(w, OPS, id));
    job = jobOf(w, 'AV-2041');
    expect(job.status).toBe('awaiting_arth_closeout');
    expect(job.handover?.status).toBe('received_by_arth');
    w = must(opsCompleteJob(w, OPS, id));
    expect(jobOf(w, 'AV-2041').status).toBe('completed');
  });

  it('services without physical originals skip handover only when configured', () => {
    let w = scenario('full');
    const id = jobOf(w, 'AV-2032').id;
    w = must(opsReviewEvidence(w, OPS, { jobId: id, approve: true }));
    expect(jobOf(w, 'AV-2032').status).toBe('awaiting_arth_closeout');
    expect(jobOf(w, 'AV-2032').steps.some((s) => s.id === 'hand_over')).toBe(false);
  });

  it('E08: reassignment invalidates prior vendor actions and packet access, and opens a new round', () => {
    let w = scenario('reassignment');
    const id = jobOf(w, 'AV-2044').id;
    const roundsBefore = w.rounds.length;
    w = must(cancelOrReassign(w, OPS, { jobId: id, mode: 'reassign' }));
    expect(selectJob(w, RAVI, id)!.approvedInstructionPacket).toBeNull();
    const blocked = submitStepProof(w, { jobId: id, vendorId: RAVI, stepId: 'collect_document', capture: cap(w, id, 'collect_document'), requestId: req() });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('forbidden');
    expect(w.rounds.length).toBe(roundsBefore + 1);
    const newRound = w.rounds.at(-1)!;
    expect(newRound.eligibleVendorIds).not.toContain(RAVI);
    expect(groupJobs(w, RAVI).finished.map((j) => j.id)).toContain(id);
  });

  it('E07: vendor "can’t continue" revokes ownership', () => {
    let w = scenario('reassignment');
    const id = jobOf(w, 'AV-2044').id;
    w = must(cantContinue(w, { jobId: id, vendorId: RAVI, reason: 'Unwell', requestId: req() }));
    expect(jobOf(w, 'AV-2044').status).toBe('reassigned');
    expect(jobOf(w, 'AV-2044').approvedInstructionPacket).toBeNull();
    expect(startJob(w, { jobId: id, vendorId: RAVI, requestId: req() }).ok).toBe(false);
  });

  it('E11/E12: issues keep ownership; extra fee is never self-approved', () => {
    let w = scenario('blocker');
    const job = jobOf(w, 'AV-2038');
    const fee = job.issues.find((i) => i.code === 'extra_fee_requested')!;
    expect(fee.fee?.decision).toBe('pending');
    w = must(raiseIssue(w, { jobId: job.id, vendorId: RAVI, code: 'office_closed', note: '', requestId: req() }));
    expect(jobOf(w, 'AV-2038').status).toBe('in_progress');
    expect(jobOf(w, 'AV-2038').vendorId).toBe(RAVI);
    expect(raiseIssue(w, { jobId: job.id, vendorId: RAVI, code: 'extra_fee_requested', note: '', requestId: req() }).ok).toBe(false);
    w = must(opsDecideFee(w, OPS, job.id, fee.id, true));
    expect(jobOf(w, 'AV-2038').issues.find((i) => i.id === fee.id)!.fee?.decision).toBe('approved');
  });

  it('vendor job data carries no customer, parent-order or other-vendor fields', () => {
    const w = scenario('full');
    const json = JSON.stringify(selectJobsForVendor(w, RAVI));
    for (const banned of ['customer', 'parentOrder', 'orderItems', 'margin', 'phone', 'email', 'Meera', 'Arjun', 'whatsapp']) {
      expect(json.toLowerCase()).not.toContain(banned.toLowerCase());
    }
  });
});
