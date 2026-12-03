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
import {
  EXCEPTION_WAIVES,
  IN_JOB_FIELD_STEPS,
  effectiveVerification,
  evaluateLocation,
  isLiveCapture,
  latestEvidence,
  openException,
  prerequisitesMet,
  validateCapture,
} from './verification';
import { EXCEPTION_LABELS } from './workflows';
import { MESSAGE_MAX, canMessage } from './messaging';
import type {
  DeclineReason,
  ErrorCode,
  EvidenceFileMeta,
  ExceptionCode,
  IssueCode,
  LocationCheck,
  ProofCapture,
  QuickReplyCode,
  Result,
  StepEvidence,
  StepId,
  VendorJob,
  VendorOffer,
  WorkStep,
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

/** One-tap completion. Only allowed for steps whose workflow configures NO proof. */
export function markStep(w0: World, cmd: JobCmd & { stepId: StepId }) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status !== 'in_progress') return fail('invalid_state', 'Start work before updating steps.');
    const step = job.steps.find((s) => s.id === cmd.stepId);
    if (!step || step.kind !== 'confirm' || step.actor !== 'vendor') return fail('validation', 'This step is completed by its own form.');
    if (step.verification) return fail('proof_required', `"${step.label}" needs a photo and your location. Use the camera button.`);
    if (step.doneAt) return ok(w, job);
    const pre = prerequisitesMet(job, step);
    if (!pre.ok) return fail('validation', `Please finish "${pre.blocking.label}" first.`);
    step.doneAt = w.clock;
    jobEvent(w, job, `${step.label}: done`);
    return ok(w, job);
  });
}

// ---- Field proof ------------------------------------------------------------------

const PROOF_EVENT: Partial<Record<StepId, string>> = {
  visit_office: 'Arrival proof recorded',
  collect_document: 'Collection proof recorded',
  add_proof: 'Document photos sent to Arth for review',
  hand_over: 'Handover proof recorded',
};

/**
 * Checks a capture against the step's EFFECTIVE rules (after approved exceptions).
 * The location verdict is recomputed here from the raw reading: a client's verdict is never trusted.
 */
const no = (code: ErrorCode, message: string) => ({ ok: false as const, code, message });

function checkProof(
  w: World,
  job: VendorJob,
  step: WorkStep,
  capture: ProofCapture,
  opts: { keptIds?: Set<string> } = {},
): { ok: true; check: LocationCheck; exceptionId?: string } | { ok: false; code: ErrorCode; message: string } {
  if (capture.mode === 'simulation' && !w.simulation.enabled) {
    return no('forbidden', 'Simulated proof is not accepted. Take a real photo with the camera.');
  }
  const eff = effectiveVerification(job, step);
  if (!eff) return no('validation', 'This step does not take photo proof.');
  const check = evaluateLocation(eff.v, capture.location, capture.photoCapturedAt, { waived: eff.waived.includes('location') });
  const err = validateCapture(eff.v, capture, check, opts);
  if (err) return no('proof_required', err);
  return { ok: true, check, exceptionId: eff.exceptionId };
}

function recordProof(
  w: World,
  job: VendorJob,
  step: WorkStep,
  capture: ProofCapture,
  check: LocationCheck,
  requestId: string,
  exceptionId: string | undefined,
): StepEvidence {
  const prev = latestEvidence(job, step.id);
  const rec: StepEvidence = {
    id: nextId(w, 'EVD'),
    jobId: job.id,
    assignmentId: job.assignmentId,
    stepId: step.id,
    vendorId: job.vendorId,
    version: (prev?.version ?? 0) + 1,
    captureMode: capture.mode,
    photos: capture.photos.map((p) => ({ ...p })),
    photoCapturedAt: capture.photoCapturedAt,
    location: check,
    clientSubmissionId: requestId,
    receivedAt: w.clock,
    review: { status: step.arthApprovalRequired ? 'pending' : 'not_required' },
    exceptionId,
    supersedes: prev?.id,
  };
  job.stepEvidence.push(rec);
  return rec;
}

/**
 * Arrival / collection proof inside an in-progress job. Records evidence and completes the
 * step (or leaves it awaiting Arth review when the workflow configures an approval gate).
 */
export function submitStepProof(w0: World, cmd: JobCmd & { stepId: StepId; capture: ProofCapture }) {
  return withOwnJob(w0, cmd, (w, job) => {
    const step = job.steps.find((s) => s.id === cmd.stepId);
    if (!step || !IN_JOB_FIELD_STEPS.includes(step.id) || step.actor !== 'vendor' || !step.verification) {
      return fail('validation', 'This step does not take photo proof here.');
    }
    if (job.status !== 'in_progress') return fail('invalid_state', 'Start work before adding proof.');
    const latest = latestEvidence(job, step.id);
    const redo = latest?.review.status === 'changes_requested';
    if (step.doneAt && !redo) return fail('already_decided', 'Proof for this step is already recorded.');
    if (latest?.review.status === 'pending') return fail('already_decided', 'Arth is checking this proof. Please wait for the result.');
    const pre = prerequisitesMet(job, step);
    if (!pre.ok) return fail('validation', `Please finish "${pre.blocking.label}" first.`);
    const r = checkProof(w, job, step, cmd.capture);
    if (!r.ok) return r;
    const rec = recordProof(w, job, step, cmd.capture, r.check, cmd.requestId, r.exceptionId);
    if (!step.arthApprovalRequired) step.doneAt = w.clock;
    jobEvent(w, job, `${PROOF_EVENT[step.id] ?? `${step.label}: proof recorded`}${rec.version > 1 ? ` (version ${rec.version})` : ''}`);
    return ok(w, job);
  });
}

/** Vendor asks Arth to authorise an exception for one step. Never bypasses proof by itself. */
export function requestStepException(w0: World, cmd: JobCmd & { stepId: StepId; code: ExceptionCode; note: string }): Result<VendorJob | string> {
  return withOwnJob<string>(w0, cmd, (w, job) => {
    if (isTerminalJob(job.status)) return fail('invalid_state', 'This job is closed.');
    const step = job.steps.find((s) => s.id === cmd.stepId);
    if (!step || step.actor !== 'vendor' || !step.verification) return fail('validation', 'This step does not need photo proof.');
    if (!step.exceptionReasons.includes(cmd.code)) return fail('validation', 'This reason cannot be used for this step. Use Report a problem instead.');
    if (openException(job, step.id)) return fail('already_decided', 'You already asked Arth about this step. Please wait for the reply.');
    if (step.doneAt && latestEvidence(job, step.id)?.review.status !== 'changes_requested') return fail('already_decided', 'Proof for this step is already recorded.');
    const id = nextId(w, 'EX');
    job.stepExceptions.push({
      id,
      ref: `EXC-${id.split('-')[1]}`,
      stepId: step.id,
      code: cmd.code,
      note: cmd.note.trim(),
      status: 'requested',
      requestedAt: w.clock,
      waives: [],
      history: [{ at: w.clock, by: 'vendor', text: `${EXCEPTION_LABELS[cmd.code]}${cmd.note.trim() ? `: ${cmd.note.trim()}` : ''}` }],
    });
    jobEvent(w, job, `Asked Arth for an exception on "${step.label}": ${EXCEPTION_LABELS[cmd.code]}`);
    w.demoLog.unshift({ id: nextId(w, 'L'), at: w.clock, text: `${job.ref}: exception requested on ${step.id} (${cmd.code}). Would waive: ${EXCEPTION_WAIVES[cmd.code].join(', ') || 'nothing (alternate location)'}.` });
    return ok(w, id);
  });
}

/**
 * Document-page proof (the add_proof step). Pages must come from the in-app camera; pages
 * kept from the previous reviewed version are re-sent as they are. Arth QC decides.
 */
export function submitEvidence(
  w0: World,
  cmd: JobCmd & { files: EvidenceFileMeta[]; acknowledged: boolean; capture: Omit<ProofCapture, 'photos'> },
) {
  return withOwnJob(w0, cmd, (w, job) => {
    const packet = job.approvedInstructionPacket!;
    const step = job.steps.find((s) => s.id === 'add_proof')!;
    if (job.status === 'evidence_submitted' || job.status === 'under_ops_review') {
      return fail('already_decided', 'Your photos were already sent. Arth is reviewing them.');
    }
    if (job.status === 'in_progress') {
      const pre = prerequisitesMet(job, step);
      if (!pre.ok) return fail('validation', `Please finish "${pre.blocking.label}" before sending photos.`);
    } else if (job.status !== 'changes_requested') {
      return fail('invalid_state', 'Photos cannot be sent at this step.');
    }
    if (!cmd.acknowledged) return fail('validation', 'Please confirm you checked the photos before sending.');
    const err = validateEvidenceSet(cmd.files, packet.expectedPages);
    if (err) return fail('validation', err);
    const prevFiles = new Set((job.evidenceVersions.at(-1)?.files ?? []).map((f) => f.id));
    const keptIds = new Set(cmd.files.filter((f) => prevFiles.has(f.id.replace(/~kept$/, '')) && f.id.endsWith('~kept')).map((f) => f.id));
    const capture: ProofCapture = { ...cmd.capture, photos: cmd.files };
    const r = checkProof(w, job, step, capture, { keptIds });
    if (!r.ok) return r;
    const rec = recordProof(w, job, step, capture, r.check, cmd.requestId, r.exceptionId);

    if (job.status === 'changes_requested') {
      job.status = 'in_progress';
      jobEvent(w, job, 'Started fixing the requested changes');
    }
    const version = job.evidenceVersions.length + 1;
    job.evidenceVersions.push({
      evidenceId: rec.id,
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
  cmd: JobCmd & { code: IssueCode; note: string; feeAmountINR?: number; photo?: EvidenceFileMeta; stepId?: StepId },
): Result<VendorJob | string> {
  return withOwnJob<string>(w0, cmd, (w, job) => {
    if (isTerminalJob(job.status)) return fail('invalid_state', 'This job is closed. Use Help in Account for questions.');
    if (cmd.code === 'extra_fee_requested' && !(cmd.feeAmountINR && cmd.feeAmountINR > 0)) {
      return fail('validation', 'Enter the fee amount the office asked for.');
    }
    if (cmd.code === 'other' && !cmd.note.trim()) return fail('validation', 'Please add a short note so Arth understands the problem.');
    if (cmd.photo) {
      if (!isLiveCapture(cmd.photo.source)) return fail('validation', 'Photos must be taken with the camera in this app.');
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
      stepId: cmd.stepId,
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
  cmd: JobCmd & { method: 'courier' | 'dropoff'; courierRef?: string; capture: ProofCapture },
) {
  return withOwnJob(w0, cmd, (w, job) => {
    if (job.status === 'handed_to_arth') return fail('already_decided', 'Handover already reported. Waiting for Arth to confirm.');
    if (job.status !== 'physical_handover_pending') return fail('invalid_state', 'Pack the documents first.');
    const step = job.steps.find((s) => s.id === 'hand_over');
    if (!step) return fail('invalid_state', 'No handover for this service.');
    const r = checkProof(w, job, step, cmd.capture);
    if (!r.ok) return r;
    const rec = recordProof(w, job, step, cmd.capture, r.check, cmd.requestId, r.exceptionId);
    job.status = 'handed_to_arth';
    // Vendor claim only. Arth receipt is a separate Ops-simulated step.
    job.handover = {
      ...job.handover!,
      status: cmd.method === 'courier' ? 'in_transit' : 'dropoff_planned',
      method: cmd.method,
      courierRef: cmd.courierRef?.trim() || undefined,
      receiptPhoto: rec.photos[0],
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

// ---- Job messages --------------------------------------------------------------

/**
 * Send a text message to Arth about this job. The request id doubles as the message's
 * client id, so a retry after a dropped connection never posts it twice.
 * Messages never change job status, steps, proof, QC or fees.
 */
export function sendJobMessage(w0: World, cmd: JobCmd & { text: string; quickReply?: QuickReplyCode }): Result<VendorJob | string> {
  return withOwnJob<string>(w0, cmd, (w, job) => {
    if (!canMessage(job)) return fail('invalid_state', 'This job is closed. Earlier messages are kept here for your records.');
    const text = cmd.text.trim();
    if (!text) return fail('validation', 'Write a message first.');
    if (text.length > MESSAGE_MAX) return fail('validation', `Keep the message under ${MESSAGE_MAX} characters.`);
    const dupe = job.conversation.messages.find((m) => m.clientId && m.clientId === cmd.requestId);
    if (dupe) return ok(w, dupe.id);
    const id = nextId(w, 'MSG');
    job.conversation.messages.push({ id, from: 'vendor', author: 'You', text, quickReply: cmd.quickReply, clientId: cmd.requestId, at: w.clock });
    // Reading your own conversation while sending.
    job.conversation.vendorReadAt = w.clock;
    return ok(w, id);
  });
}

/** Opening the conversation marks Arth's messages (and their notifications) as read. Naturally idempotent. */
export function markConversationRead(w0: World, vendorId: string, jobId: string): Result<null> {
  const job0 = findOwnJob(w0, vendorId, jobId);
  if (!job0) return fail('not_found', NOT_FOUND);
  const link = `/work/${jobId}/messages`;
  const unreadNotes = w0.notifications.some((n) => n.vendorId === vendorId && !n.read && n.link === link);
  const latest = job0.conversation.messages.at(-1)?.at;
  if (!unreadNotes && (!latest || (job0.conversation.vendorReadAt && job0.conversation.vendorReadAt >= latest))) return ok(w0, null);
  const w = draft(w0);
  const job = findOwnJob(w, vendorId, jobId)!;
  job.conversation.vendorReadAt = w.clock;
  for (const n of w.notifications) if (n.vendorId === vendorId && n.link === link) n.read = true;
  return ok(w, null);
}
