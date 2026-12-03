/**
 * Vendor-scoped read model. Every selector REQUIRES the active vendorId.
 * (Real scoping must be enforced by the backend; this simulates it.)
 * Never reads world.demoLog, world.rounds eligibility lists or other vendors.
 */
import { isAfterOrEqual } from './core';
import { isRevokedJob } from './transitions';
import { currentFieldStep, effectiveVerification, latestEvidence, openException, stepPhase } from './verification';
import { EXCEPTION_LABELS } from './workflows';
import type { AppNotification, Issue, JobStatus, StepId, VendorJob, VendorOffer, World } from './types';

export function selectVendorProfile(w: World, vendorId: string) {
  const v = w.vendors.find((x) => x.id === vendorId);
  if (!v) return undefined;
  // Display-only profile; no identity documents exist in the model.
  const { name, displayRole, specialties, areas, languages } = v;
  return { id: v.id, name, displayRole, specialties, areas, languages };
}

export function selectOffersForVendor(w: World, vendorId: string): VendorOffer[] {
  return w.offers.filter((o) => o.recipientVendorId === vendorId);
}

export function selectOffer(w: World, vendorId: string, offerId: string): VendorOffer | undefined {
  return w.offers.find((o) => o.id === offerId && o.recipientVendorId === vendorId);
}

export function isOfferOpen(w: World, o: VendorOffer) {
  return (o.status === 'delivered' || o.status === 'viewed') && !isAfterOrEqual(w.clock, o.responseDeadlineISO);
}

export function groupOffers(w: World, vendorId: string) {
  const all = selectOffersForVendor(w, vendorId);
  const byResponse = (a: VendorOffer, b: VendorOffer) => a.responseDeadlineISO.localeCompare(b.responseDeadlineISO);
  return {
    available: all.filter((o) => isOfferOpen(w, o)).sort(byResponse),
    waiting: all.filter((o) => o.status === 'interested'),
    past: all
      .filter((o) => !isOfferOpen(w, o) && o.status !== 'interested')
      .sort((a, b) => b.responseDeadlineISO.localeCompare(a.responseDeadlineISO)),
  };
}

/** Revoked jobs return a limited record: no instruction packet, no evidence files. */
function redact(job: VendorJob): VendorJob {
  if (!isRevokedJob(job.status)) return job;
  return {
    ...job,
    approvedInstructionPacket: null,
    evidenceVersions: [],
    issues: [],
    stepEvidence: [],
    stepExceptions: [],
    // Conversation access ends with the assignment.
    conversation: { assignmentId: job.conversation.assignmentId, messages: [] },
  };
}

export function selectJobsForVendor(w: World, vendorId: string): VendorJob[] {
  return w.jobs.filter((j) => j.vendorId === vendorId).map(redact);
}

export function selectJob(w: World, vendorId: string, jobId: string): VendorJob | undefined {
  const j = w.jobs.find((x) => x.id === jobId && x.vendorId === vendorId);
  return j ? redact(j) : undefined;
}

export type JobGroup = 'attention' | 'progress' | 'waiting' | 'finished';

export function hasOpenBlocker(job: VendorJob): Issue | undefined {
  return job.issues.find(
    (i) => i.status !== 'resolved' && ['office_closed', 'document_not_found', 'cannot_finish_on_time', 'extra_fee_requested'].includes(i.code),
  );
}

export function jobGroup(job: VendorJob): JobGroup {
  switch (job.status) {
    case 'confirmed':
    case 'ready_to_start':
    case 'changes_requested':
    case 'qc_approved':
    case 'physical_handover_pending':
      return 'attention';
    case 'in_progress':
      return job.issues.some((i) => i.status === 'response_received') ? 'attention' : 'progress';
    case 'evidence_submitted':
    case 'under_ops_review':
    case 'handed_to_arth':
    case 'awaiting_arth_closeout':
      return job.issues.some((i) => i.status === 'response_received') ? 'attention' : 'waiting';
    default:
      return 'finished';
  }
}

const ATTENTION_PRIORITY: Partial<Record<JobStatus, number>> = {
  changes_requested: 0,
  confirmed: 1,
  ready_to_start: 1,
  physical_handover_pending: 2,
  qc_approved: 2,
  in_progress: 3,
};

export function groupJobs(w: World, vendorId: string) {
  const jobs = selectJobsForVendor(w, vendorId);
  const by = (g: JobGroup) => jobs.filter((j) => jobGroup(j) === g);
  const sortByDue = (a: VendorJob, b: VendorJob) => a.dueISO.localeCompare(b.dueISO);
  return {
    attention: by('attention').sort(
      (a, b) => (ATTENTION_PRIORITY[a.status] ?? 9) - (ATTENTION_PRIORITY[b.status] ?? 9) || sortByDue(a, b),
    ),
    progress: by('progress').sort(sortByDue),
    waiting: by('waiting').sort(sortByDue),
    finished: by('finished').sort((a, b) => (b.completedAt ?? b.confirmedAt).localeCompare(a.completedAt ?? a.confirmedAt)),
  };
}

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  confirmed: 'Job confirmed',
  ready_to_start: 'Ready to start',
  in_progress: 'In progress',
  evidence_submitted: 'Sent for review',
  under_ops_review: 'Arth is reviewing',
  changes_requested: 'Changes requested',
  qc_approved: 'Photos approved',
  physical_handover_pending: 'Handover pending',
  handed_to_arth: 'Awaiting Arth confirmation',
  awaiting_arth_closeout: 'Received by Arth',
  completed: 'Work completed',
  cancelled: 'Job cancelled',
  reassigned: 'No longer assigned',
};

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

export const JOB_STATUS_TONE: Record<JobStatus, Tone> = {
  confirmed: 'primary',
  ready_to_start: 'primary',
  in_progress: 'primary',
  evidence_submitted: 'neutral',
  under_ops_review: 'neutral',
  changes_requested: 'warning',
  qc_approved: 'success',
  physical_handover_pending: 'warning',
  handed_to_arth: 'neutral',
  awaiting_arth_closeout: 'neutral',
  completed: 'success',
  cancelled: 'danger',
  reassigned: 'neutral',
};

export interface NextAction {
  title: string;
  /** "What happens next?" in plain words. */
  explanation: string;
  cta?: { label: string; to: string } | { label: string; action: 'start' | 'pack' };
}

export function proofCta(stepId: StepId, photo: boolean): string {
  if (!photo) return 'Record my location';
  switch (stepId) {
    case 'visit_office':
      return 'Take arrival photo';
    case 'collect_document':
      return 'Take collection photo';
    case 'hand_over':
      return 'Take handover photo';
    default:
      return 'Open camera';
  }
}

export function nextAction(job: VendorJob): NextAction {
  const base = `/work/${job.id}`;
  const lastReview = job.evidenceVersions.at(-1)?.review;
  const nextConfirm = job.steps.find((s) => s.kind === 'confirm' && !s.doneAt);
  switch (job.status) {
    case 'confirmed':
    case 'ready_to_start':
      return {
        title: 'Start work when you are ready',
        explanation: 'Read the steps below, then tap Start work. Arth will see that you have begun.',
        cta: { label: 'Start work', action: 'start' },
      };
    case 'in_progress': {
      const field = currentFieldStep(job);
      if (field) {
        const ex = openException(job, field.id);
        if (ex) {
          return { title: `Waiting for Arth: ${EXCEPTION_LABELS[ex.code].toLowerCase()}`, explanation: `You asked Arth about "${field.label}". Arth will reply here.` };
        }
        const eff = effectiveVerification(job, field)!;
        return {
          title: field.label,
          explanation: field.instructions.join(' '),
          cta: { label: proofCta(field.id, eff.v.photo.required), to: `${base}/proof/${field.id}` },
        };
      }
      if (nextConfirm && !nextConfirm.verification) {
        return { title: nextConfirm.label, explanation: nextConfirm.hint };
      }
      const proof = job.steps.find((s) => s.id === 'add_proof');
      return {
        title: proof?.label === 'Send photos to Arth' || !proof ? 'Add photos of the document' : proof.label,
        explanation: 'Take a clear photo of every page and send them to Arth for review.',
        cta: { label: 'Add photos', to: `${base}/proof/add_proof` },
      };
    }
    case 'evidence_submitted':
    case 'under_ops_review':
      return {
        title: 'Arth is checking your photos',
        explanation: 'You do not need to do anything now. We will tell you here if anything needs fixing.',
      };
    case 'changes_requested':
      return {
        title: 'Upload clearer photos',
        explanation: lastReview?.reason ?? 'Arth asked for changes to your photos.',
        cta: { label: 'Fix now', to: `${base}/proof/add_proof` },
      };
    case 'qc_approved':
      return {
        title: 'Hand over the original documents',
        explanation: 'Arth approved your photos. Pack the originals and follow the handover steps.',
        cta: { label: 'Hand over documents', to: `${base}/handover` },
      };
    case 'physical_handover_pending':
      return {
        title: 'Send the originals to Arth',
        explanation: 'Tell us when the courier collects them or when you drop them at the Arth office.',
        cta: { label: 'Report handover', to: `${base}/handover` },
      };
    case 'handed_to_arth':
      return {
        title: 'Waiting for Arth to receive the originals',
        explanation: 'You reported the handover. The job finishes after Arth confirms it received the documents.',
      };
    case 'awaiting_arth_closeout':
      return {
        title: 'Arth received the documents',
        explanation: 'Arth is doing final checks. You will see "Work completed" when it is closed.',
      };
    case 'completed':
      return { title: 'Work completed', explanation: 'Nothing else to do. Thank you.' };
    case 'cancelled':
      return { title: 'Job cancelled', explanation: 'Arth cancelled this job. You do not need to do anything.' };
    case 'reassigned':
      return { title: 'No longer assigned to you', explanation: 'This job is no longer yours. The job details have been removed.' };
  }
}

export function selectNotifications(w: World, vendorId: string): AppNotification[] {
  return w.notifications.filter((n) => n.vendorId === vendorId);
}

export const unreadCount = (w: World, vendorId: string) => selectNotifications(w, vendorId).filter((n) => !n.read).length;

export function workSummary(w: World, vendorId: string) {
  const g = groupJobs(w, vendorId);
  return { toWorkOn: g.attention.length + g.progress.length, waiting: g.waiting.length };
}

// ---- Presentation helpers for the redesigned screens (pure, vendor-scoped input) ----

/**
 * Pages Arth asked to redo on the latest rejected version (1-based).
 * Reasons are free text in this prototype; "page N" mentions are parsed. A reason that
 * names no page (e.g. "wrong document") means every page must be retaken.
 */
export function flaggedPages(job: VendorJob): number[] {
  const latest = job.evidenceVersions.at(-1);
  if (!latest?.review || latest.review.decision !== 'rejected_with_reason') return [];
  const total = Math.max(latest.files.length, job.approvedInstructionPacket?.expectedPages ?? 0);
  const found = [...(latest.review.reason ?? '').matchAll(/page\s+(\d+)/gi)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= Math.max(total, 1));
  const unique = [...new Set(found)].sort((a, b) => a - b);
  return unique.length ? unique : Array.from({ length: total }, (_, i) => i + 1);
}

export const pagesLabel = (pages: number[], total: number) =>
  pages.length === 0 || pages.length >= total ? 'all pages' : pages.length === 1 ? `page ${pages[0]}` : `pages ${pages.slice(0, -1).join(', ')} and ${pages.at(-1)}`;

export type StageState = 'done' | 'current' | 'waiting' | 'todo' | 'blocked';
export interface JourneyStage {
  id: string;
  label: string;
  state: StageState;
  at?: string;
  note?: string;
  /** Step whose proof can be expanded under this stage. */
  proofStepId?: StepId;
}

/**
 * Vendor-facing progress derived from the job and its workflow. Unlike the raw step list, a QC
 * rejection does NOT restart progress: earlier work stays done and a "Fix photos" stage is inserted.
 */
export function journey(job: VendorJob): JourneyStage[] {
  const step = (id: StepId) => job.steps.find((s) => s.id === id);
  const firstSubmit = job.evidenceVersions[0]?.submittedAt;
  const latest = job.evidenceVersions.at(-1);
  const approvedAt = job.evidenceVersions.find((v) => v.review?.decision === 'approved')?.review?.reviewedAt;
  const s = job.status;
  const reviewing = s === 'evidence_submitted' || s === 'under_ops_review';
  const stages: JourneyStage[] = [
    { id: 'start', label: 'Start work', state: s === 'confirmed' || s === 'ready_to_start' ? 'current' : 'done', at: job.eventLog.find((e) => /^Work started/.test(e.text))?.at },
  ];
  for (const id of ['visit_office', 'collect_document'] as StepId[]) {
    const st = step(id);
    if (!st) continue;
    const phase = s === 'in_progress' ? stepPhase(job, st) : st.doneAt ? 'recorded' : 'upcoming';
    const ev = latestEvidence(job, id);
    stages.push({
      id,
      label: st.label,
      state: st.doneAt ? 'done' : phase === 'blocked' ? 'blocked' : phase === 'awaiting_review' ? 'waiting' : 'todo',
      at: st.doneAt,
      proofStepId: ev ? id : undefined,
      note: phase === 'changes_requested' ? 'New photo needed' : undefined,
    });
  }
  const proof = step('add_proof');
  stages.push({ id: 'photos', label: proof?.label ?? 'Send photos to Arth', state: firstSubmit ? 'done' : 'todo', at: firstSubmit, proofStepId: firstSubmit ? 'add_proof' : undefined });
  if (job.evidenceVersions.some((v) => v.review?.decision === 'rejected_with_reason') || s === 'changes_requested') {
    stages.push({
      id: 'fix',
      label: 'Fix photos',
      state: s === 'changes_requested' ? 'current' : 'done',
      at: s === 'changes_requested' ? undefined : latest?.submittedAt,
      note: `${job.evidenceVersions.filter((v) => v.review?.decision === 'rejected_with_reason').length} correction round(s)`,
    });
  }
  stages.push({ id: 'review', label: step('send_review')?.label ?? 'Arth checks photos', state: approvedAt ? 'done' : reviewing ? 'waiting' : 'todo', at: approvedAt });
  if (job.steps.some((x) => x.id === 'hand_over')) {
    const h = job.handover;
    stages.push({
      id: 'handover',
      label: 'Hand over originals',
      state: h?.reportedAt ? 'done' : s === 'qc_approved' || s === 'physical_handover_pending' ? 'current' : 'todo',
      at: h?.reportedAt,
      proofStepId: latestEvidence(job, 'hand_over') ? 'hand_over' : undefined,
    });
    stages.push({ id: 'received', label: 'Arth receives originals', state: h?.receivedAt ? 'done' : s === 'handed_to_arth' ? 'waiting' : 'todo', at: h?.receivedAt });
  }
  stages.push({ id: 'closed', label: 'Job closed', state: s === 'completed' ? 'done' : s === 'awaiting_arth_closeout' ? 'waiting' : 'todo', at: job.completedAt });
  // The first not-done stage becomes current when the vendor has work to do and nothing else is marked.
  if (!stages.some((x) => x.state === 'current' || x.state === 'waiting' || x.state === 'blocked')) {
    const first = stages.find((x) => x.state === 'todo');
    if (first) first.state = 'current';
  }
  return stages;
}

/** One-line "what's happening" for waiting jobs (no vendor action). */
export function waitingSummary(job: VendorJob): { title: string; since?: string } {
  switch (job.status) {
    case 'evidence_submitted':
    case 'under_ops_review':
      return { title: 'Arth is checking your photos', since: job.evidenceVersions.at(-1)?.submittedAt };
    case 'handed_to_arth':
      return { title: 'Waiting for Arth to receive the originals', since: job.handover?.reportedAt };
    case 'awaiting_arth_closeout':
      return { title: 'Arth is closing the job', since: job.handover?.receivedAt ?? job.evidenceVersions.at(-1)?.review?.reviewedAt };
    default:
      return { title: JOB_STATUS_LABEL[job.status] };
  }
}

export const isFinishedJob = (job: VendorJob) => ['completed', 'cancelled', 'reassigned'].includes(job.status);
