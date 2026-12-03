/**
 * Asynchronous mock adapter for VENDOR commands. No network requests are made.
 * - Identity comes from the simulated session (world.activeVendorId), never from UI params.
 * - Configurable latency; 'offline' rejects without changing state;
 *   'flaky' applies every other request but loses the acknowledgement, so the
 *   UI's retry (same idempotency key) is exercised.
 * Ops/demo methods are NOT exposed here (see src/demo/useDemoOps.ts).
 */
import * as svc from '@/domain/vendorService';
import { addMinutes, draft } from '@/domain/core';
import { sweepExpiry } from '@/domain/clock';
import type { DeclineReason, EvidenceFileMeta, ExceptionCode, IssueCode, ProofCapture, QuickReplyCode, Result, StepId, World } from '@/domain/types';
import type { DemoStore } from './store';

export class NetworkError extends Error {
  constructor(message = "Couldn't reach Arth. Check your connection and try again.") {
    super(message);
    this.name = 'NetworkError';
  }
}

export class CommandError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'CommandError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function tick(w: World, minutes: number): World {
  const next = draft(w);
  next.clock = addMinutes(w.clock, minutes);
  sweepExpiry(next);
  return next;
}

export function createVendorApi(store: DemoStore) {
  const browserOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

  async function exec<T>(fn: (w: World, vendorId: string) => Result<T>, opts: { silent?: boolean } = {}): Promise<T> {
    if (store.latencyMs > 0) await sleep(store.latencyMs);
    const w = store.getSnapshot();
    if (w.network === 'offline' || browserOffline()) throw new NetworkError();
    // Simulated time passes with each real action, so timelines read naturally.
    // The tick is discarded if the command is rejected.
    const input = opts.silent || store.tickMinutes === 0 ? w : tick(w, store.tickMinutes);
    const r = fn(input, w.activeVendorId);
    if (!r.ok) throw new CommandError(r.code, r.message);
    // An idempotent replay returns the input untouched: keep the original world (no tick, no change).
    if (r.world !== input) store.setWorld(r.world);
    if (!opts.silent && w.network === 'flaky' && store.consumeFlakyDrop()) {
      throw new NetworkError('The connection dropped before Arth confirmed. Tap Try again; it will not be sent twice.');
    }
    return r.value;
  }

  return {
    viewOffer: (offerId: string) => exec((w, v) => svc.viewOffer(w, v, offerId), { silent: true }),
    respondToOffer: (requestId: string, offerId: string, available: boolean, reason?: DeclineReason) =>
      exec((w, v) => svc.respondToOffer(w, { offerId, vendorId: v, available, reason, requestId })),
    acknowledgeJob: (jobId: string) => exec((w, v) => svc.acknowledgeJob(w, v, jobId), { silent: true }),
    startJob: (requestId: string, jobId: string) => exec((w, v) => svc.startJob(w, { jobId, vendorId: v, requestId })),
    markStep: (requestId: string, jobId: string, stepId: StepId) =>
      exec((w, v) => svc.markStep(w, { jobId, vendorId: v, stepId, requestId })),
    submitEvidence: (requestId: string, jobId: string, files: EvidenceFileMeta[], acknowledged: boolean, capture: Omit<ProofCapture, 'photos'>) =>
      exec((w, v) => svc.submitEvidence(w, { jobId, vendorId: v, files, acknowledged, capture, requestId })),
    submitStepProof: (requestId: string, jobId: string, stepId: StepId, capture: ProofCapture) =>
      exec((w, v) => svc.submitStepProof(w, { jobId, vendorId: v, stepId, capture, requestId })),
    requestStepException: (requestId: string, jobId: string, stepId: StepId, code: ExceptionCode, note: string) =>
      exec((w, v) => svc.requestStepException(w, { jobId, vendorId: v, stepId, code, note, requestId })),
    raiseIssue: (
      requestId: string,
      jobId: string,
      input: { code: IssueCode; note: string; feeAmountINR?: number; photo?: EvidenceFileMeta; stepId?: StepId },
    ) => exec((w, v) => svc.raiseIssue(w, { jobId, vendorId: v, requestId, ...input })),
    replyToIssue: (requestId: string, jobId: string, issueId: string, text: string) =>
      exec((w, v) => svc.replyToIssue(w, { jobId, vendorId: v, issueId, text, requestId })),
    markPacked: (requestId: string, jobId: string) => exec((w, v) => svc.markPacked(w, { jobId, vendorId: v, requestId })),
    reportPhysicalHandover: (
      requestId: string,
      jobId: string,
      input: { method: 'courier' | 'dropoff'; courierRef?: string; capture: ProofCapture },
    ) => exec((w, v) => svc.reportPhysicalHandover(w, { jobId, vendorId: v, requestId, ...input })),
    cantContinue: (requestId: string, jobId: string, reason: string) =>
      exec((w, v) => svc.cantContinue(w, { jobId, vendorId: v, reason, requestId })),
    sendJobMessage: (requestId: string, jobId: string, text: string, quickReply?: QuickReplyCode) =>
      exec((w, v) => svc.sendJobMessage(w, { jobId, vendorId: v, text, quickReply, requestId })),
    markConversationRead: (jobId: string) => exec((w, v) => svc.markConversationRead(w, v, jobId), { silent: true }),
    markNotificationRead: (id: string) => exec((w, v) => svc.markNotificationRead(w, v, id), { silent: true }),
    markAllNotificationsRead: () => exec((w, v) => svc.markAllNotificationsRead(w, v), { silent: true }),
  };
}

export type VendorApi = ReturnType<typeof createVendorApi>;
