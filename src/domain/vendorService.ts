/**
 * Vendor-callable commands. Pure: (world, input) => Result.
 * Every command requires the acting vendorId and re-checks recipient/ownership,
 * simulating the backend authorization that production must enforce itself.
 *
 * Ops/system decisions (selection, QC, receipt, closeout) are NOT here; they live
 * in src/mock/ops.ts behind an ops actor check.
 */
import { alreadyProcessed, draft, fail, isAfterOrEqual, jobEvent, markProcessed, nextId, notify, ok } from './core';
import { validateEvidenceFile, validateEvidenceSet } from './evidence';
import { canJob, canOffer, isActiveLoad, isTerminalJob } from './transitions';
import type {
  DeclineReason,
  EvidenceFileMeta,
  IssueCode,
  Result,
  StepId,
  VendorJob,
  VendorOffer,
  World,
} from './types';

export const ISSUE_LABELS: Record<IssueCode, string> = {
  office_closed: 'Office closed',
  document_not_found: 'Document not found',
  need_more_information: 'Need more information',
  extra_fee_requested: 'Extra fee requested',
  cannot_finish_on_time: 'Cannot finish on time',
  other: 'Other',
};

function findOwnOffer(w: World, vendorId: string, offerId: string): VendorOffer | undefined {
  // Not-found and not-yours are indistinguishable on purpose (E13).
  return w.offers.find((o) => o.id === offerId && o.recipientVendorId === vendorId);
}

function findOwnJob(w: World, vendorId: string, jobId: string): VendorJob | undefined {
  return w.jobs.find((j) => j.id === jobId && j.vendorId === vendorId);
}

const NOT_FOUND = 'We could not find this item in your account.';

function revokedMessage(job: VendorJob) {
  return job.status === 'cancelled'
    ? 'This job was cancelled by Arth. No further action is needed.'
    : 'This job is no longer assigned to you. No further action is needed.';
}

export function activeLoad(w: World, vendorId: string) {
  return w.jobs.filter((j) => j.vendorId === vendorId && isActiveLoad(j.status)).length;
}

// ---- Offers ------------------------------------------------------------------

/** delivered -> viewed. Naturally idempotent. */
export function viewOffer(w0: World, vendorId: string, offerId: string): Result<VendorOffer> {
  const w = draft(w0);
  const offer = findOwnOffer(w, vendorId, offerId);
  if (!offer) return fail('not_found', NOT_FOUND);
  if (offer.status === 'delivered') {
    offer.status = 'viewed';
    offer.version += 1;
  }
  return ok(w, offer);
}

export interface RespondInput {
  offerId: string;
  vendorId: string;
  available: boolean;
  reason?: DeclineReason;
  requestId: string;
}

export function respondToOffer(w0: World, input: RespondInput): Result<VendorOffer> {
  const { offerId, vendorId, available, reason, requestId } = input;
  if (alreadyProcessed(w0, requestId)) {
    const o = findOwnOffer(w0, vendorId, offerId);
    return o ? ok(w0, o) : fail('not_found', NOT_FOUND);
  }
  const w = draft(w0);
  const offer = findOwnOffer(w, vendorId, offerId);
  if (!offer) return fail('not_found', NOT_FOUND);
  const vendor = w.vendors.find((v) => v.id === vendorId);
  if (!vendor?.active) return fail('inactive', 'Your vendor account is not active right now. Please contact Arth support in the app.');
  const round = w.rounds.find((r) => r.id === offer.roundId);

  if (offer.status === 'withdrawn' || round?.status === 'withdrawn') {
    return fail('withdrawn', 'Arth cancelled this offer. It is no longer available.');
  }
  if (offer.status === 'expired') return fail('expired', 'This offer has expired. You can no longer respond.');
  if (offer.status === 'selected') return fail('already_decided', 'This job is already confirmed for you. Open it under My work.');
  if (offer.status === 'not_selected') return fail('already_decided', 'This job was assigned to another vendor.');
  if (offer.status === 'declined') return fail('already_decided', 'You already said you are not available for this offer.');

  const windowOpen = !isAfterOrEqual(w.clock, offer.responseDeadlineISO) && round?.status === 'open';

  if (available) {
    if (offer.status === 'interested') {
      // Same answer twice with a new key: no new event (idempotent by outcome).
      markProcessed(w, requestId);
      return ok(w, offer);
    }
    if (!windowOpen) return fail('expired', 'This offer has expired. You can no longer respond.');
    if (activeLoad(w, vendorId) >= vendor.maxConcurrentJobs) {
      return fail('capacity', `You already have ${vendor.maxConcurrentJobs} active jobs, the most allowed right now. Finish one to take new work.`);
    }
    if (!canOffer(offer.status, 'interested')) return fail('invalid_state', 'This offer cannot be answered now.');
    offer.status = 'interested';
    offer.respondedAt = w.clock;
    offer.version += 1;
    notify(
      w,
      vendorId,
      'response_received',
      'Response received',
      `You said you're available for ${offer.ref}. We'll confirm here if the job is yours.`,
      `/offers/${offer.id}`,
    );
  } else {
    if (offer.status === 'interested') {
      if (round?.status !== 'open') return fail('already_decided', 'Arth is already confirming this job. You can no longer cancel.');
      offer.declineReason = 'cancelled_availability';
    } else {
      if (!windowOpen) return fail('expired', 'This offer has expired. You can no longer respond.');
      offer.declineReason = reason ?? 'other';
    }
    if (!canOffer(offer.status, 'declined')) return fail('invalid_state', 'This offer cannot be answered now.');
    offer.status = 'declined';
    offer.respondedAt = w.clock;
    offer.version += 1;
  }
  markProcessed(w, requestId);
  return ok(w, offer);
}

// ---- Jobs ----------------------------------------------------------------------

interface JobCmd {
  jobId: string;
  vendorId: string;
  requestId: string;
}

/** Shared guard: request replay, ownership and revocation. */
function withOwnJob<T>(
  w0: World,
  { jobId, vendorId, requestId }: JobCmd,
  fn: (w: World, job: VendorJob) => Result<T> | T,
): Result<T | VendorJob> {
  if (alreadyProcessed(w0, requestId)) {
    const j = findOwnJob(w0, vendorId, jobId);
    return j ? ok(w0, j) : fail('not_found', NOT_FOUND);
  }
  const w = draft(w0);
  const job = findOwnJob(w, vendorId, jobId);
  if (!job) return fail('not_found', NOT_FOUND);
  if (job.status === 'cancelled' || job.status === 'reassigned') return fail('forbidden', revokedMessage(job));
  const r = fn(w, job);
  if (r && typeof r === 'object' && 'ok' in r) {
    if (r.ok) markProcessed(r.world, requestId);
    return r;
  }
  markProcessed(w, requestId);
  return ok(w, r as T);
}

/** confirmed -> ready_to_start, when the vendor first opens the job packet. */
export function acknowledgeJob(w0: World, vendorId: string, jobId: string): Result<VendorJob> {
  const w = draft(w0);
  const job = findOwnJob(w, vendorId, jobId);
  if (!job) return fail('not_found', NOT_FOUND);
  if (job.status === 'confirmed') {
    job.status = 'ready_to_start';
    jobEvent(w, job, 'You opened the job details');
  }
  return ok(w, job);
}

export function startJob(w0: World, cmd: JobCmd) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status === 'in_progress') return ok(w, job);
    if (!canJob(job.status, 'in_progress') || job.status === 'changes_requested') {
      return fail('invalid_state', 'This job cannot be started from its current step.');
    }
    job.status = 'in_progress';
    jobEvent(w, job, 'Work started');
    return ok(w, job);
  });
}

const STEP_ORDER: StepId[] = ['visit_office', 'collect_document', 'add_proof', 'send_review', 'hand_over'];

export function markStep(w0: World, cmd: JobCmd & { stepId: StepId }) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status !== 'in_progress') return fail('invalid_state', 'Start work before updating steps.');
    const step = job.steps.find((s) => s.id === cmd.stepId);
    if (!step || step.kind !== 'confirm') return fail('validation', 'This step is completed by its own form.');
    if (step.doneAt) return ok(w, job);
    const idx = STEP_ORDER.indexOf(step.id);
    const blocking = job.steps.find((s) => s.kind === 'confirm' && STEP_ORDER.indexOf(s.id) < idx && !s.doneAt);
    if (blocking) return fail('validation', `Please finish "${blocking.label}" first.`);
    step.doneAt = w.clock;
    jobEvent(w, job, step.id === 'visit_office' ? 'Office visit recorded' : 'Document collected');
    return ok(w, job);
  });
}

export function submitEvidence(
  w0: World,
  cmd: JobCmd & { files: EvidenceFileMeta[]; acknowledged: boolean },
) {
  return withOwnJob(w0, cmd, (w, job) => {
    const packet = job.approvedInstructionPacket!;
    if (job.status === 'evidence_submitted' || job.status === 'under_ops_review') {
      return fail('already_decided', 'Your photos were already sent. Arth is reviewing them.');
    }
    if (job.status === 'in_progress') {
      const collected = job.steps.find((s) => s.id === 'collect_document')?.doneAt;
      if (!collected) return fail('validation', 'Mark "Collect document" as done before sending photos.');
    } else if (job.status !== 'changes_requested') {
      return fail('invalid_state', 'Photos cannot be sent at this step.');
    }
    if (!cmd.acknowledged) return fail('validation', 'Please confirm you checked the photos before sending.');
    const err = validateEvidenceSet(cmd.files, packet.expectedPages);
    if (err) return fail('validation', err);

    if (job.status === 'changes_requested') {
      job.status = 'in_progress';
      jobEvent(w, job, 'Started fixing the requested changes');
    }
    const version = job.evidenceVersions.length + 1;
    job.evidenceVersions.push({
      version,
      serverRef: nextId(w, 'EV'),
      files: cmd.files.map((f) => ({ ...f })),
      submittedAt: w.clock,
    });
    for (const s of job.steps) if (s.id === 'add_proof' || s.id === 'send_review') s.doneAt = w.clock;
    job.status = 'evidence_submitted';
    jobEvent(w, job, `Photos sent to Arth for review (version ${version})`);
    return ok(w, job);
  });
}

export function raiseIssue(
  w0: World,
  cmd: JobCmd & { code: IssueCode; note: string; feeAmountINR?: number; photo?: EvidenceFileMeta },
): Result<VendorJob | string> {
  return withOwnJob<string>(w0, cmd, (w, job) => {
    if (isTerminalJob(job.status)) return fail('invalid_state', 'This job is closed. Use Help in Account for questions.');
    if (cmd.code === 'extra_fee_requested' && !(cmd.feeAmountINR && cmd.feeAmountINR > 0)) {
      return fail('validation', 'Enter the fee amount the office asked for.');
    }
    if (cmd.code === 'other' && !cmd.note.trim()) return fail('validation', 'Please add a short note so Arth understands the problem.');
    if (cmd.photo) {
      const e = validateEvidenceFile(cmd.photo);
      if (e) return fail('validation', e);
    }
    const id = nextId(w, 'IS');
    const text = cmd.note.trim() || ISSUE_LABELS[cmd.code];
    job.issues.unshift({
      id,
      ref: `HELP-${id.split('-')[1]}`,
      code: cmd.code,
      status: 'sent',
      createdAt: w.clock,
      photo: cmd.photo,
      messages: [{ id: nextId(w, 'M'), from: 'vendor', author: 'You', text, at: w.clock }],
      fee: cmd.code === 'extra_fee_requested' ? { amountINR: cmd.feeAmountINR!, decision: 'pending' } : undefined,
    });
    jobEvent(w, job, `Problem reported: ${ISSUE_LABELS[cmd.code]}`);
    return ok(w, id);
  });
}

export function replyToIssue(w0: World, cmd: JobCmd & { issueId: string; text: string }) {
  return withOwnJob(w0, cmd, (w, job) => {
    const issue = job.issues.find((i) => i.id === cmd.issueId);
    if (!issue) return fail('not_found', NOT_FOUND);
    if (issue.status === 'resolved') return fail('invalid_state', 'This request is resolved. Report a new problem if you need help.');
    if (!cmd.text.trim()) return fail('validation', 'Type a message first.');
    issue.messages.push({ id: nextId(w, 'M'), from: 'vendor', author: 'You', text: cmd.text.trim(), at: w.clock });
    issue.status = 'sent';
    return ok(w, job);
  });
}

export function markPacked(w0: World, cmd: JobCmd) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status === 'physical_handover_pending') return ok(w, job);
    if (job.status !== 'qc_approved' || !job.approvedInstructionPacket?.requiresPhysicalHandover) {
      return fail('invalid_state', 'Handover is not open for this job yet.');
    }
    job.status = 'physical_handover_pending';
    job.handover = { ...(job.handover ?? { status: 'not_ready' }), status: 'ready_for_handover', packedAt: w.clock };
    jobEvent(w, job, 'You packed the original documents');
    return ok(w, job);
  });
}

export function reportPhysicalHandover(
  w0: World,
  cmd: JobCmd & { method: 'courier' | 'dropoff'; courierRef?: string; receiptPhoto?: EvidenceFileMeta },
) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status === 'handed_to_arth') return fail('already_decided', 'Handover already reported. Waiting for Arth to confirm.');
    if (job.status !== 'physical_handover_pending') return fail('invalid_state', 'Pack the documents first.');
    if (cmd.receiptPhoto) {
      const e = validateEvidenceFile(cmd.receiptPhoto);
      if (e) return fail('validation', e);
    }
    job.status = 'handed_to_arth';
    // Vendor claim only. Arth receipt is a separate Ops-simulated step.
    job.handover = {
      ...job.handover!,
      status: cmd.method === 'courier' ? 'in_transit' : 'dropoff_planned',
      method: cmd.method,
      courierRef: cmd.courierRef?.trim() || undefined,
      receiptPhoto: cmd.receiptPhoto,
      reportedAt: w.clock,
    };
    jobEvent(w, job, cmd.method === 'courier' ? 'You reported: courier collected the documents' : 'You reported: dropped at Arth office');
    return ok(w, job);
  });
}

/** E07: vendor can't continue. Revokes ownership; Ops starts reassignment off-screen. */
export function cantContinue(w0: World, cmd: JobCmd & { reason: string }) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (['handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status)) {
      return fail('invalid_state', 'Originals are already with Arth. Use Need help instead.');
    }
    if (!canJob(job.status, 'reassigned')) return fail('invalid_state', 'This job cannot be released now.');
    job.status = 'reassigned';
    job.closedReason = `You released this job: ${cmd.reason}`;
    job.approvedInstructionPacket = null;
    jobEvent(w, job, 'You told Arth you cannot continue. Access to job details was removed.');
    w.demoLog.unshift({ id: nextId(w, 'L'), at: w.clock, text: `${job.ref}: vendor released the job (${cmd.reason}). Ops would start a new controlled round.` });
    return ok(w, job);
  });
}

// ---- Notifications ----------------------------------------------------------------

export function markNotificationRead(w0: World, vendorId: string, id: string): Result<null> {
  const w = draft(w0);
  const n = w.notifications.find((x) => x.id === id && x.vendorId === vendorId);
  if (!n) return fail('not_found', NOT_FOUND);
  n.read = true;
  return ok(w, null);
}

export function markAllNotificationsRead(w0: World, vendorId: string): Result<null> {
  const w = draft(w0);
  for (const n of w.notifications) if (n.vendorId === vendorId) n.read = true;
  return ok(w, null);
}
