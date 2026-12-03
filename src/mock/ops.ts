/**
 * DEV-ONLY simulated Ops / system authority.
 * This is NOT an Ops console and NOT part of the vendor UI. Vendor features are
 * lint-blocked from importing this module, and every function rejects a vendor actor.
 */
import { addMinutes, draft, fail, jobEvent, logDemo, nextId, notify, ok } from '@/domain/core';
import { sweepExpiry } from '@/domain/clock';
import { canJob, isActiveLoad, isTerminalJob } from '@/domain/transitions';
import { ISSUE_LABELS } from '@/domain/vendorService';
import { buildWorkflow, EXCEPTION_LABELS } from '@/domain/workflows';
import { EXCEPTION_WAIVES } from '@/domain/verification';
import type { Actor, CaptureSimulation, ExpectedLocation, NetworkMode, Result, TaskTemplate, VendorJob, World } from '@/domain/types';

export const OPS: Actor = { role: 'ops' };
const REVIEWER = 'Priya (Arth team)';

function guard(actor: Actor): Result<never> | null {
  return actor.role === 'ops' ? null : fail('forbidden', 'Only Arth can do this.');
}

const vendorName = (w: World, id: string) => w.vendors.find((v) => v.id === id)?.name ?? id;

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
    workflowId: t.workflowId,
    steps: buildWorkflow(t.workflowId, t.packet),
    approvedInstructionPacket: structuredClone(t.packet),
    assignmentId: nextId(w, 'AS'),
    stepEvidence: [],
    stepExceptions: [],
    dueISO: t.deadlineISO,
    agreedPayoutINR: round.payoutINR,
    evidenceVersions: [],
    issues: [],
    conversation: { assignmentId: '', messages: [] },
    eventLog: [],
    confirmedAt: w.clock,
  };
  job.conversation.assignmentId = job.assignmentId;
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
  // Mirror the QC decision onto the canonical proof record. Earlier records are never touched.
  const rec = job.stepEvidence.find((e) => e.id === latest.evidenceId);
  if (rec) rec.review = { status: input.approve ? 'approved' : 'changes_requested', remarks: latest.review.reason, reviewer: REVIEWER, reviewedAt: w.clock };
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

/**
 * Arth review of arrival/collection proof, for steps whose workflow sets arthApprovalRequired.
 * Approving opens the next steps; requesting changes keeps the original record and asks for a new one.
 */
export function opsReviewStepEvidence(
  w0: World,
  actor: Actor,
  input: { jobId: string; evidenceId: string; approve: boolean; remarks?: string },
): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, input.jobId);
  const rec = job?.stepEvidence.find((e) => e.id === input.evidenceId);
  if (!job || !rec) return fail('not_found', 'Proof not found.');
  if (rec.stepId === 'add_proof') return fail('invalid_state', 'Use Approve photos / Request changes for document pages.');
  if (rec.review.status !== 'pending') return fail('invalid_state', 'This proof is not waiting for review.');
  if (!input.approve && !input.remarks?.trim()) return fail('validation', 'Requesting changes needs a clear reason for the vendor.');
  const step = job.steps.find((s) => s.id === rec.stepId)!;
  rec.review = { status: input.approve ? 'approved' : 'changes_requested', remarks: input.remarks?.trim() || undefined, reviewer: REVIEWER, reviewedAt: w.clock };
  if (input.approve) {
    step.doneAt = w.clock;
    jobEvent(w, job, `Arth approved your proof for "${step.label}"`);
    notify(w, job.vendorId, 'proof_approved', 'Proof approved', `${job.ref}: ${step.label}. You can continue.`, `/work/${job.id}`);
  } else {
    step.doneAt = undefined;
    jobEvent(w, job, `Arth asked for new proof for "${step.label}": ${rec.review.remarks}`);
    notify(w, job.vendorId, 'proof_changes_requested', 'New photo needed', `${job.ref}: ${rec.review.remarks}`, `/work/${job.id}/proof/${step.id}`);
  }
  logDemo(w, `${job.ref}: Ops ${input.approve ? 'approved' : 'requested changes on'} ${rec.stepId} proof v${rec.version}.`);
  return ok(w, null);
}

/** Arth decides a vendor's step exception. Approval records what is waived; it never fakes proof. */
export function opsDecideStepException(
  w0: World,
  actor: Actor,
  input: { jobId: string; exceptionId: string; approve: boolean; note?: string; alternateLocation?: ExpectedLocation },
): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, input.jobId);
  const ex = job?.stepExceptions.find((e) => e.id === input.exceptionId);
  if (!job || !ex) return fail('not_found', 'Exception not found.');
  if (ex.status !== 'requested') return fail('invalid_state', 'Already decided.');
  if (isTerminalJob(job.status)) return fail('invalid_state', 'Job is closed.');
  if (input.approve && ex.code === 'wrong_office' && !input.alternateLocation) return fail('validation', 'Approving a different office needs the alternate location.');
  ex.status = input.approve ? 'approved' : 'declined';
  ex.decidedAt = w.clock;
  ex.decidedBy = REVIEWER;
  if (input.approve) {
    ex.waives = [...EXCEPTION_WAIVES[ex.code]];
    if (ex.code === 'wrong_office') ex.alternateLocation = input.alternateLocation;
  }
  const text =
    input.note?.trim() ||
    (input.approve
      ? ex.code === 'wrong_office'
        ? `Approved. Go to ${input.alternateLocation!.label}. Your proof will be checked against that place.`
        : ex.waives.includes('photo')
          ? 'Approved. Skip the photo for this step. We still need your location.'
          : 'Approved. Location is not needed for this step. We still need the photo.'
      : 'Not approved. Please try again, or report a problem if you are stuck.');
  ex.history.push({ at: w.clock, by: 'arth', text });
  const step = job.steps.find((s) => s.id === ex.stepId)!;
  jobEvent(w, job, `Arth ${input.approve ? 'approved' : 'declined'} your request on "${step.label}" (${EXCEPTION_LABELS[ex.code]})`);
  notify(w, job.vendorId, 'exception_decided', input.approve ? 'Request approved' : 'Request not approved', `${job.ref}: ${step.label}. ${text}`, `/work/${job.id}`);
  logDemo(w, `${job.ref}: Ops ${input.approve ? 'approved' : 'declined'} exception ${ex.ref} (${ex.code}).`);
  return ok(w, null);
}

/** DEMO ONLY: labelled simulated camera and location. */
export function setCaptureSimulation(w0: World, actor: Actor, patch: Partial<CaptureSimulation>): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  w.simulation = { ...w.simulation, ...patch };
  logDemo(w, `Capture simulation: ${w.simulation.enabled ? `on (camera ${w.simulation.camera}, location ${w.simulation.location})` : 'off (real device camera and location)'}.`);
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
  job.handover = { ...job.handover!, status: 'received_by_arth', receivedAt: w.clock, receivedBy: 'Arth office' };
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

// ---- Job messages (simulated Arth Operations) ------------------------------------

/** Team label only. Never a personal name with a phone number or email. */
export const ARTH_TEAM = 'Arth Operations';

/** Arth has read the conversation up to now ("Seen by Arth"). */
export function opsMarkConversationRead(w0: World, actor: Actor, jobId: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, jobId);
  if (!job) return fail('not_found', 'Job not found.');
  job.conversation.arthReadAt = w.clock;
  return ok(w, null);
}

/** Arth sends a message. It notifies the vendor with a deep link to the conversation. It changes nothing else. */
export function opsSendJobMessage(w0: World, actor: Actor, jobId: string, text: string): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  const job = opsJob(w, jobId);
  if (!job || isTerminalJob(job.status)) return fail('invalid_state', 'Conversation is closed.');
  job.conversation.messages.push({ id: nextId(w, 'MSG'), from: 'arth', author: ARTH_TEAM, text, at: w.clock });
  job.conversation.arthReadAt = w.clock;
  const preview = text.length > 70 ? `${text.slice(0, 67)}...` : text;
  notify(w, job.vendorId, 'arth_message', 'New message from Arth', `${job.ref}: ${preview}`, `/work/${job.id}/messages`);
  logDemo(w, `${job.ref}: Ops sent a message.`);
  return ok(w, null);
}

/**
 * Canned Arth reply for the prototype. Replies always send the vendor back to the
 * structured flow (proof step, problem report, fee request); they never approve anything.
 */
export function simulatedArthReply(job: VendorJob): string | null {
  const last = job.conversation.messages.at(-1);
  if (!last || last.from !== 'vendor') return null;
  const t = last.text.toLowerCase();
  switch (last.quickReply) {
    case 'reached_office':
      return 'Thanks. When you are at the entrance, take the arrival photo from the job page. That is what records your visit.';
    case 'long_queue':
      return 'Noted, thank you. Keep your place. Your due time stays the same unless we change it in the app.';
    case 'running_late':
      return "Thanks for telling us. If you can't finish by the due time, send Report a problem > Cannot finish on time so we can plan.";
    case 'need_directions':
      return "Directions are on the job page under Office details. If the office has moved, tap Can't take the photo? on the arrival step and we'll decide.";
    case 'office_closed':
      return 'Thanks. Please send Report a problem > Office closed so we can decide the next step. You keep the job meanwhile.';
    case 'document_not_ready':
      return 'Understood. Please send Report a problem > Document not found and add what the counter told you.';
    case 'fee_asked':
      return "Please don't pay yet. Send an Extra fee request from Report a problem with the amount. Only an approval in the app counts.";
  }
  if (/\b(fee|fees|pay|paid|payment|charge|money|rupees?)\b|₹/.test(t)) {
    return "Please don't pay anything yet. Send an Extra fee request from Report a problem. Only an approval in the app counts.";
  }
  if (/\b(approve|approved|ok to skip|skip|is it fine|photo ok)\b/.test(t)) {
    return "We can't approve photos or steps in chat. Your proof is checked in Arth review and the result shows on the job.";
  }
  return "Thanks, we've got your message. Someone from Arth Operations will reply here.";
}

export function setAutoReply(w0: World, actor: Actor, on: boolean): Result<null> {
  const g = guard(actor);
  if (g) return g;
  const w = draft(w0);
  w.autoReply = on;
  return ok(w, null);
}
