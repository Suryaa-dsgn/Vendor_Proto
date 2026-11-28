import type { JobStatus, OfferStatus } from './types';

/** 5A: only these offer transitions are valid. */
export const OFFER_TRANSITIONS: Record<OfferStatus, OfferStatus[]> = {
  delivered: ['viewed', 'interested', 'declined', 'expired', 'withdrawn'],
  viewed: ['interested', 'declined', 'expired', 'withdrawn'],
  // Prototype addition: 'declined' from 'interested' models "Cancel availability" before the round closes.
  interested: ['selected', 'not_selected', 'withdrawn', 'expired', 'declined'],
  declined: [],
  expired: [],
  withdrawn: [],
  selected: [],
  not_selected: [],
};

const REVOKE: JobStatus[] = ['cancelled', 'reassigned'];

/** 5B: only these job transitions are valid. */
export const JOB_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  confirmed: ['ready_to_start', 'in_progress', ...REVOKE],
  ready_to_start: ['in_progress', ...REVOKE],
  in_progress: ['evidence_submitted', ...REVOKE],
  evidence_submitted: ['under_ops_review', ...REVOKE],
  under_ops_review: ['changes_requested', 'qc_approved', ...REVOKE],
  changes_requested: ['in_progress', ...REVOKE],
  qc_approved: ['physical_handover_pending', 'awaiting_arth_closeout', ...REVOKE],
  physical_handover_pending: ['handed_to_arth', ...REVOKE],
  handed_to_arth: ['awaiting_arth_closeout'],
  awaiting_arth_closeout: ['completed'],
  completed: [],
  cancelled: [],
  reassigned: [],
};

export const canOffer = (from: OfferStatus, to: OfferStatus) => OFFER_TRANSITIONS[from].includes(to);
export const canJob = (from: JobStatus, to: JobStatus) => JOB_TRANSITIONS[from].includes(to);

export const TERMINAL_JOB: JobStatus[] = ['completed', 'cancelled', 'reassigned'];
export const REVOKED_JOB: JobStatus[] = ['cancelled', 'reassigned'];
export const isTerminalJob = (s: JobStatus) => TERMINAL_JOB.includes(s);
export const isRevokedJob = (s: JobStatus) => REVOKED_JOB.includes(s);

/** Jobs that count against a vendor's approved concurrent load. */
export const isActiveLoad = (s: JobStatus) => !isTerminalJob(s) && s !== 'awaiting_arth_closeout';
