/**
 * DEV-ONLY simulated Ops / system authority.
 * This is NOT an Ops console and NOT part of the vendor UI. Vendor features are
 * lint-blocked from importing this module, and every function rejects a vendor actor.
 */
import { addMinutes, draft, fail, jobEvent, logDemo, nextId, notify, ok } from '@/domain/core';
import { sweepExpiry } from '@/domain/clock';
import { canJob, isActiveLoad, isTerminalJob } from '@/domain/transitions';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { Actor, NetworkMode, Result, TaskTemplate, VendorJob, WorkStep, World } from '@/domain/types';

export const OPS: Actor = { role: 'ops' };
const REVIEWER = 'Priya (Arth team)';

function guard(actor: Actor): Result<never> | null {
  return actor.role === 'ops' ? null : fail('forbidden', 'Only Arth can do this.');
}

const vendorName = (w: World, id: string) => w.vendors.find((v) => v.id === id)?.name ?? id;

export function buildSteps(): WorkStep[] {
  return [
    { id: 'visit_office', label: 'Visit office', hint: 'Go to the office counter during working hours.', kind: 'confirm' },
    { id: 'collect_document', label: 'Collect document', hint: 'Get the certified copy from the counter.', kind: 'confirm' },
    { id: 'add_proof', label: 'Add proof', hint: 'Take a clear photo of every page.', kind: 'evidence' },
    { id: 'send_review', label: 'Send for Arth review', hint: 'Arth checks the photos before handover.', kind: 'review' },
    { id: 'hand_over', label: 'Hand over original', hint: 'Send or drop the originals to Arth.', kind: 'handover' },
  ];
}

export function createDispatchRound(
  w0: World,
  actor: Actor,
  input: { template: TaskTemplate; eligibleVendorIds: string[]; payoutINR: number; responseMinutes: number },
): Result<string> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const roundId = nextId(w, 'R');
  const expiresAt = addMinutes(w.clock, input.responseMinutes);
  const recipients = input.eligibleVendorIds.filter((id) => w.vendors.find((v) => v.id === id)?.active);
  w.rounds.push({
    id: roundId,
    template: input.template,
    eligibleVendorIds: recipients,
    payoutINR: input.payoutINR,
    expiresAt,
    status: 'open',
    createdAt: w.clock,
  });
  for (const vid of recipients) {
    const t = input.template;
    const offerId = nextId(w, 'OF');
    w.offers.push({
      id: offerId,
      ref: `Offer ${t.ref}`,
      roundId,
      recipientVendorId: vid,
      taskPacketId: t.taskPacketId,
      serviceLabel: t.serviceLabel,
      officeLabel: t.officeLabel,
      broadArea: t.broadArea,
      description: t.description,
      prerequisites: t.prerequisites,
      estimatedTurnaround: t.estimatedTurnaround,
      payoutINR: input.payoutINR,
      deadlineISO: t.deadlineISO,
      responseDeadlineISO: expiresAt,
      status: 'delivered',
      version: 1,
    });
    notify(w, vid, 'new_offer', 'New offer', `${t.serviceLabel} at ${t.officeLabel}.`, `/offers/${offerId}`);
  }
  logDemo(w, `${input.template.ref}: offer round ${roundId} sent to ${recipients.map((id) => vendorName(w, id)).join(', ')}.`);
  return ok(w, roundId);
}

/**
 * Simulated atomic single-winner selection. Deterministic rule:
 * eligible + active + under capacity, then lowest active load, then highest
 * trust score, then stable vendor id. Never response timing or randomness.
 */
export function closeRoundAndSelect(w0: World, actor: Actor, roundId: string): Result<string> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const round = w.rounds.find((r) => r.id === roundId);
  if (!round) return fail('not_found', 'Round not found.');
  // The "lock": a round can only be closed once. A second concurrent close is rejected.
  if (round.status !== 'open') return fail('already_decided', `Round is already ${round.status}.`);
  const offers = w.offers.filter((o) => o.roundId === roundId);
  const load = (vid: string) => w.jobs.filter((j) => j.vendorId === vid && isActiveLoad(j.status)).length;
  const candidates = offers
    .filter((o) => o.status === 'interested')
    .map((o) => ({ o, v: w.vendors.find((v) => v.id === o.recipientVendorId)! }))
    .filter(({ v }) => v?.active && round.eligibleVendorIds.includes(v.id) && load(v.id) < v.maxConcurrentJobs)
    .sort((a, b) => load(a.v.id) - load(b.v.id) || b.v.trustScore - a.v.trustScore || a.v.id.localeCompare(b.v.id));
  if (candidates.length === 0) return fail('validation', 'No eligible interested vendor yet. Wait, expire the round, or start a backup round.');

  const winner = candidates[0];
  const t = round.template;
  const jobId = nextId(w, 'JB');
  const job: VendorJob = {
    id: jobId,
    ref: t.ref,
    vendorId: winner.v.id,
    roundId,
    taskPacketId: t.taskPacketId,
    serviceLabel: t.serviceLabel,
    officeLabel: t.officeLabel,
    broadArea: t.broadArea,
    status: 'confirmed',
    steps: t.packet.requiresPhysicalHandover ? buildSteps() : buildSteps().filter((s) => s.id !== 'hand_over'),
    approvedInstructionPacket: structuredClone(t.packet),
    dueISO: t.deadlineISO,
    agreedPayoutINR: round.payoutINR,
    evidenceVersions: [],
    issues: [],
    eventLog: [],
    confirmedAt: w.clock,
  };
  jobEvent(w, job, 'Arth confirmed this job for you');
  w.jobs.push(job);
  round.status = 'closed';
  round.winnerVendorId = winner.v.id;

  for (const o of offers) {
    if (o.id === winner.o.id) {
      o.status = 'selected';
      o.jobId = jobId;
      notify(w, o.recipientVendorId, 'job_confirmed', 'Job confirmed', `${t.ref} is yours. Open My work to start.`, `/work/${jobId}`);
    } else if (o.status === 'interested') {
      o.status = 'not_selected';
      notify(w, o.recipientVendorId, 'not_selected', 'Assigned to another vendor', `${o.ref} was assigned to another vendor. Thank you for responding.`, `/offers/${o.id}`);
    } else if (o.status === 'delivered' || o.status === 'viewed') {
      o.status = 'withdrawn';
      notify(w, o.recipientVendorId, 'offer_withdrawn', 'Offer no longer available', `${o.ref} is no longer available.`, `/offers/${o.id}`);
    } else continue;
    o.version += 1;
  }
  logDemo(
    w,
    `${t.ref}: round closed. Winner ${winner.v.name} (rule: load ${load(winner.v.id) - 1}, trust ${winner.v.trustScore}). ` +
      `${candidates.length - 1} other interested vendor(s) marked not selected.`,
  );
  return ok(w, jobId);
}

export function expireRound(w0: World, actor: Actor, roundId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const round = w.rounds.find((r) => r.id === roundId);
  if (!round || round.status !== 'open') return fail('already_decided', 'Round is not open.');
  round.status = 'expired';
  for (const o of w.offers.filter((x) => x.roundId === roundId)) {
    if (['delivered', 'viewed', 'interested'].includes(o.status)) {
      o.status = 'expired';
      o.version += 1;
      notify(w, o.recipientVendorId, 'offer_expired', 'Offer expired', `${o.ref} is no longer open.`, `/offers/${o.id}`);
    }
  }
  logDemo(w, `${round.template.ref}: round expired by Ops. No vendor available: Ops exception (demo only).`);
  return ok(w, null);
}

export function withdrawRound(w0: World, actor: Actor, roundId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const round = w.rounds.find((r) => r.id === roundId);
  if (!round || round.status !== 'open') return fail('already_decided', 'Round is not open.');
  round.status = 'withdrawn';
  for (const o of w.offers.filter((x) => x.roundId === roundId)) {
    if (['delivered', 'viewed', 'interested'].includes(o.status)) {
      o.status = 'withdrawn';
      o.version += 1;
      notify(w, o.recipientVendorId, 'offer_withdrawn', 'Offer cancelled', `Arth cancelled ${o.ref}. It is no longer available.`, `/offers/${o.id}`);
    }
  }
  logDemo(w, `${round.template.ref}: offer withdrawn by Ops.`);
  return ok(w, null);
}

function opsJob(w: World, jobId: string) {
  return w.jobs.find((j) => j.id === jobId);
}

export function opsStartReview(w0: World, actor: Actor, jobId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, jobId);
  if (!job || job.status !== 'evidence_submitted') return fail('invalid_state', 'No new photos waiting.');
  job.status = 'under_ops_review';
  jobEvent(w, job, 'Arth started reviewing your photos');
  return ok(w, null);
}

export function opsReviewEvidence(
  w0: World,
  actor: Actor,
  input: { jobId: string; approve: boolean; reason?: string },
): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, input.jobId);
  if (!job) return fail('not_found', 'Job not found.');
  if (job.status === 'evidence_submitted') job.status = 'under_ops_review';
  if (job.status !== 'under_ops_review') return fail('invalid_state', 'No photos waiting for review.');
  const latest = job.evidenceVersions.at(-1);
  if (!latest) return fail('invalid_state', 'No photos were submitted.');
  if (!input.approve && !input.reason?.trim()) return fail('validation', 'A rejection needs a clear reason for the vendor.');
  latest.review = {
    decision: input.approve ? 'approved' : 'rejected_with_reason',
    reason: input.approve ? undefined : input.reason!.trim(),
    reviewer: REVIEWER,
    reviewedAt: w.clock,
  };
  if (input.approve) {
    const needsHandover = job.approvedInstructionPacket?.requiresPhysicalHandover;
    if (needsHandover) {
      job.status = 'qc_approved';
      job.handover = { status: 'not_ready' };
      jobEvent(w, job, `Arth approved your photos (version ${latest.version})`);
      notify(w, job.vendorId, 'review_approved', 'Photos approved', `${job.ref}: next, hand over the original documents.`, `/work/${job.id}`);
    } else {
      job.status = 'qc_approved';
      jobEvent(w, job, `Arth approved your proof (version ${latest.version})`);
      job.status = 'awaiting_arth_closeout';
      notify(w, job.vendorId, 'review_approved', 'Proof approved', `${job.ref}: no handover needed. Arth will close the job.`, `/work/${job.id}`);
    }
  } else {
    job.status = 'changes_requested';
    for (const s of job.steps) if (s.id === 'add_proof' || s.id === 'send_review') s.doneAt = undefined;
    jobEvent(w, job, `Changes requested on version ${latest.version}: ${latest.review.reason}`);
    notify(w, job.vendorId, 'changes_requested', 'Changes requested', `${job.ref}: ${latest.review.reason}`, `/work/${job.id}`);
  }
  logDemo(w, `${job.ref}: Ops ${input.approve ? 'approved' : 'rejected'} evidence v${latest.version}.`);
  return ok(w, null);
}

function findIssue(w: World, jobId: string, issueId: string) {
  const job = opsJob(w, jobId);
  return { job, issue: job?.issues.find((i) => i.id === issueId) };
}

export function opsMarkIssueReviewing(w0: World, actor: Actor, jobId: string, issueId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const { issue } = findIssue(w, jobId, issueId);
  if (!issue || issue.status === 'resolved') return fail('invalid_state', 'Issue not open.');
  issue.status = 'under_review';
  return ok(w, null);
}

export function opsReplyToIssue(w0: World, actor: Actor, jobId: string, issueId: string, text: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const { job, issue } = findIssue(w, jobId, issueId);
  if (!job || !issue || issue.status === 'resolved') return fail('invalid_state', 'Issue not open.');
  issue.messages.push({ id: nextId(w, 'M'), from: 'arth', author: REVIEWER, text, at: w.clock });
  issue.status = 'response_received';
  notify(w, job.vendorId, 'arth_replied', 'Arth replied', `${job.ref}: ${ISSUE_LABELS[issue.code]}`, `/work/${job.id}/issues/${issue.id}`);
  logDemo(w, `${job.ref}: Ops replied to ${issue.ref}.`);
  return ok(w, null);
}

export function opsDecideFee(w0: World, actor: Actor, jobId: string, issueId: string, approve: boolean): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const { job, issue } = findIssue(w, jobId, issueId);
  if (!job || !issue?.fee || issue.fee.decision !== 'pending') return fail('invalid_state', 'No pending fee request.');
  issue.fee.decision = approve ? 'approved' : 'declined';
  issue.fee.decidedAt = w.clock;
  issue.messages.push({
    id: nextId(w, 'M'),
    from: 'arth',
    author: REVIEWER,
    text: approve
      ? `Approved: you may pay the sample fee of ₹${issue.fee.amountINR}. Keep the receipt; it is handled separately from your payout.`
      : 'Please do not pay this fee. We are checking with the office and will update you here.',
    at: w.clock,
  });
  issue.status = 'response_received';
  notify(w, job.vendorId, 'arth_replied', approve ? 'Extra fee approved' : 'Extra fee not approved', `${job.ref}: see Arth's reply.`, `/work/${job.id}/issues/${issue.id}`);
  logDemo(w, `${job.ref}: Ops ${approve ? 'approved' : 'declined'} extra fee ₹${issue.fee.amountINR}.`);
  return ok(w, null);
}

export function opsResolveIssue(w0: World, actor: Actor, jobId: string, issueId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const { job, issue } = findIssue(w, jobId, issueId);
  if (!job || !issue || issue.status === 'resolved') return fail('invalid_state', 'Issue not open.');
  issue.status = 'resolved';
  issue.messages.push({ id: nextId(w, 'M'), from: 'arth', author: REVIEWER, text: 'Marked as resolved. Report a new problem if anything else comes up.', at: w.clock });
  logDemo(w, `${job.ref}: Ops resolved ${issue.ref}.`);
  return ok(w, null);
}

export function opsConfirmPhysicalReceipt(w0: World, actor: Actor, jobId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, jobId);
  if (!job || job.status !== 'handed_to_arth') return fail('invalid_state', 'Vendor has not reported a handover yet.');
  job.status = 'awaiting_arth_closeout';
  job.handover = { ...job.handover!, status: 'received_by_arth', receivedAt: w.clock, receivedBy: 'Arth office (sample)' };
  const step = job.steps.find((s) => s.id === 'hand_over');
  if (step) step.doneAt = w.clock;
  jobEvent(w, job, 'Arth received the original documents');
  notify(w, job.vendorId, 'handover_confirmed', 'Handover confirmed', `${job.ref}: Arth received the originals.`, `/work/${job.id}`);
  logDemo(w, `${job.ref}: Ops confirmed physical receipt.`);
  return ok(w, null);
}

export function opsCompleteJob(w0: World, actor: Actor, jobId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, jobId);
  if (!job || !canJob(job.status, 'completed')) return fail('invalid_state', 'Job is not ready for closeout.');
  job.status = 'completed';
  job.completedAt = w.clock;
  jobEvent(w, job, 'Arth closed the job. Work completed.');
  notify(w, job.vendorId, 'job_completed', 'Job completed', `${job.ref} is complete. Thank you.`, `/work/${job.id}`);
  logDemo(w, `${job.ref}: Ops closed the job.`);
  return ok(w, null);
}

/**
 * Revoke current ownership. 'reassign' also opens a new controlled round for
 * other eligible vendors. Historical payout/expenses stay with the job record.
 */
export function cancelOrReassign(
  w0: World,
  actor: Actor,
  input: { jobId: string; mode: 'cancel' | 'reassign'; newEligibleVendorIds?: string[] },
): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, input.jobId);
  if (!job || isTerminalJob(job.status) || !canJob(job.status, input.mode === 'cancel' ? 'cancelled' : 'reassigned')) {
    return fail('invalid_state', 'This job cannot be cancelled or reassigned now.');
  }
  job.status = input.mode === 'cancel' ? 'cancelled' : 'reassigned';
  job.approvedInstructionPacket = null;
  job.closedReason = input.mode === 'cancel' ? 'Cancelled by Arth' : 'Reassigned by Arth';
  jobEvent(w, job, input.mode === 'cancel' ? 'Arth cancelled this job' : 'This job is no longer assigned to you');
  notify(
    w,
    job.vendorId,
    'job_cancelled',
    input.mode === 'cancel' ? 'Job cancelled' : 'Job no longer assigned',
    `${job.ref}: no further action needed. Job details were removed.`,
    `/work/${job.id}`,
  );
  logDemo(w, `${job.ref}: Ops ${input.mode === 'cancel' ? 'cancelled' : 'revoked'} assignment from ${vendorName(w, job.vendorId)}.`);
  if (input.mode === 'reassign') {
    const round = w.rounds.find((r) => r.id === job.roundId);
    const others = (input.newEligibleVendorIds ?? w.vendors.map((v) => v.id)).filter((id) => id !== job.vendorId);
    if (round && others.length) {
      const r = createDispatchRound(w, OPS, { template: round.template, eligibleVendorIds: others, payoutINR: round.payoutINR, responseMinutes: 60 });
      if (r.ok) return ok(r.world, null);
    }
  }
  return ok(w, null);
}

export function advanceClock(w0: World, actor: Actor, minutes: number): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  w.clock = addMinutes(w.clock, minutes);
  sweepExpiry(w);
  logDemo(w, `Clock advanced ${minutes} min.`);
  return ok(w, null);
}

export function setNetwork(w0: World, actor: Actor, mode: NetworkMode): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  w.network = mode;
  logDemo(w, `Network set to ${mode}.`);
  return ok(w, null);
}

export function switchPersona(w0: World, actor: Actor, vendorId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  if (!w0.vendors.some((v) => v.id === vendorId)) return fail('not_found', 'Unknown persona.');
  const w = draft(w0);
  w.activeVendorId = vendorId;
  logDemo(w, `Persona switched to ${vendorName(w, vendorId)}.`);
  return ok(w, null);
}
