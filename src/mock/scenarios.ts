/**
 * Deterministic demo scenes. Built by replaying the same domain commands the
 * app uses (no hand-written impossible states), with the clock moved between steps.
 */
import { logDemo } from '@/domain/core';
import { sweepExpiry } from '@/domain/clock';
import { markPacked, markStep, raiseIssue, reportPhysicalHandover, respondToOffer, startJob, submitEvidence } from '@/domain/vendorService';
import type { EvidenceFileMeta, Result, TaskTemplate, World } from '@/domain/types';
import {
  closeRoundAndSelect,
  createDispatchRound,
  opsCompleteJob,
  opsConfirmPhysicalReceipt,
  opsReviewEvidence,
  OPS,
} from './ops';
import { NOW, T, VENDORS, at } from './fixtures';

export interface ScenarioDef {
  id: string;
  label: string;
  summary: string;
  build: () => World;
}

function must<T>(r: Result<T>): { world: World; value: T } {
  if (!r.ok) throw new Error(`Scenario build failed: ${r.message}`);
  return { world: r.world, value: r.value };
}

function base(scenarioId: string): World {
  return {
    schema: 1,
    scenarioId,
    clock: NOW,
    activeVendorId: 'v-ravi',
    vendors: structuredClone(VENDORS),
    rounds: [],
    offers: [],
    jobs: [],
    notifications: [],
    processedRequests: {},
    demoLog: [],
    network: 'online',
    seq: 100,
    signedIn: true,
    onboarded: true,
  };
}

let k = 0;
const rid = () => `seed-${++k}`;

class Builder {
  constructor(public w: World) {}
  time(iso: string) {
    this.w.clock = iso;
    return this;
  }
  round(t: TaskTemplate, recipients: string[], payout: number, responseMinutes: number): string {
    const r = must(createDispatchRound(this.w, OPS, { template: t, eligibleVendorIds: recipients, payoutINR: payout, responseMinutes }));
    this.w = r.world;
    return r.value;
  }
  offerId(roundId: string, vendorId: string) {
    return this.w.offers.find((o) => o.roundId === roundId && o.recipientVendorId === vendorId)!.id;
  }
  respond(roundId: string, vendorId: string, available: boolean) {
    this.w = must(respondToOffer(this.w, { offerId: this.offerId(roundId, vendorId), vendorId, available, requestId: rid(), reason: 'busy' })).world;
    return this;
  }
  close(roundId: string): string {
    const r = must(closeRoundAndSelect(this.w, OPS, roundId));
    this.w = r.world;
    return r.value;
  }
  /** Round -> vendor interested -> selected. Returns job id. */
  assign(t: TaskTemplate, vendorId = 'v-ravi', payout = 650, others: string[] = ['v-meera']) {
    const r = this.round(t, [vendorId, ...others], payout, 120);
    this.respond(r, vendorId, true);
    return this.close(r);
  }
  start(jobId: string, vendorId = 'v-ravi') {
    this.w = must(startJob(this.w, { jobId, vendorId, requestId: rid() })).world;
    return this;
  }
  step(jobId: string, stepId: 'visit_office' | 'collect_document', vendorId = 'v-ravi') {
    this.w = must(markStep(this.w, { jobId, vendorId, stepId, requestId: rid() })).world;
    return this;
  }
  submit(jobId: string, pages: number, vendorId = 'v-ravi', tag = 'v1') {
    const files: EvidenceFileMeta[] = Array.from({ length: pages }, (_, i) => ({
      id: `sample-${jobId}-${tag}-${i + 1}`,
      name: `page-${i + 1}.jpg`,
      type: 'image/jpeg',
      sizeBytes: 1_400_000 + i * 120_000,
      source: 'sample',
      label: `Page ${i + 1}`,
    }));
    this.w = must(submitEvidence(this.w, { jobId, vendorId, files, acknowledged: true, requestId: rid() })).world;
    return this;
  }
  review(jobId: string, approve: boolean, reason?: string) {
    this.w = must(opsReviewEvidence(this.w, OPS, { jobId, approve, reason })).world;
    return this;
  }
  /** Mark everything created so far as already seen. */
  settle() {
    for (const n of this.w.notifications) n.read = true;
    this.w.demoLog = [];
    return this;
  }
  done(note: string) {
    this.w.clock = NOW;
    logDemo(this.w, `Scenario loaded: ${note}`);
    return this.w;
  }
}

const S = (id: string) => new Builder(base(id));

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'full',
    label: 'Full demo (mixed stages)',
    summary: 'Several jobs at different stages, one new offer, one waiting for assignment, past offers.',
    build: () => {
      const b = S('full');
      // Completed job last week.
      b.time(at(-6, 10));
      const j29 = b.assign(T.AV2029, 'v-ravi', 700);
      b.time(at(-5, 11)).start(j29).step(j29, 'visit_office').time(at(-5, 12, 10)).step(j29, 'collect_document').submit(j29, 2);
      b.time(at(-5, 15)).review(j29, true);
      b.w = must(markPacked(b.w, { jobId: j29, vendorId: 'v-ravi', requestId: rid() })).world;
      b.w = must(reportPhysicalHandover(b.w, { jobId: j29, vendorId: 'v-ravi', method: 'courier', courierRef: 'DC-55120 (sample)', requestId: rid() })).world;
      b.time(at(-4, 11)).w = must(opsConfirmPhysicalReceipt(b.w, OPS, j29)).world;
      b.time(at(-3, 16)).w = must(opsCompleteJob(b.w, OPS, j29)).world;
      // Expired past offer.
      b.time(at(-2, 9));
      b.round(T.AV2017, ['v-ravi', 'v-arjun'], 600, 60);
      b.time(at(-2, 10, 5));
      sweepExpiry(b.w);
      // QC rework job: blurry page 2.
      b.time(at(-1, 9));
      const j35 = b.assign(T.AV2035, 'v-ravi', 650);
      b.time(at(-1, 10, 15)).start(j35).step(j35, 'visit_office').time(at(-1, 11, 40)).step(j35, 'collect_document');
      b.time(at(-1, 11, 55)).submit(j35, 2);
      // Fee proof job under review (no handover service).
      b.time(at(-1, 14));
      const j32 = b.assign(T.AV2032, 'v-ravi', 480, []);
      b.time(at(0, 8, 50)).start(j32).step(j32, 'visit_office').step(j32, 'collect_document').time(at(0, 9, 5)).submit(j32, 1);
      // In-progress job: office visited.
      b.time(at(-1, 16));
      const j38 = b.assign(T.AV2038, 'v-ravi', 650);
      b.time(at(0, 9)).start(j38);
      b.time(at(0, 9, 20)).step(j38, 'visit_office');
      b.settle();
      b.time(at(0, 9, 25)).review(j35, false, 'Page 2 is blurry. Please upload a clearer photo.');
      // Waiting for assignment.
      const r44 = b.time(at(0, 8, 30)).round(T.AV2044, ['v-ravi', 'v-meera'], 900, 180);
      b.respond(r44, 'v-ravi', true).respond(r44, 'v-meera', true);
      // Fresh offer.
      b.time(at(0, 9, 28)).round(T.AV2041, ['v-ravi', 'v-meera'], 650, 120);
      return b.done('Full demo');
    },
  },
  {
    id: 'fresh_offer',
    label: '1. Fresh offer (no work yet)',
    summary: 'Ravi has no assigned work and one new Certified Copy offer.',
    build: () => {
      const b = S('fresh_offer');
      b.time(at(0, 9, 25)).round(T.AV2041, ['v-ravi', 'v-meera'], 650, 120);
      return b.done('Fresh offer');
    },
  },
  {
    id: 'multiple_interest',
    label: '2. Two vendors interested',
    summary: 'Meera already said available. Ravi responds, then close the round: one winner by rule. Switch persona to see the other outcome.',
    build: () => {
      const b = S('multiple_interest');
      // Give Meera an existing active job so the deterministic rule (lower load) is visible.
      b.time(at(-1, 10));
      b.assign(T.AV2050, 'v-meera', 650, []);
      b.settle();
      const r = b.time(at(0, 9)).round(T.AV2044, ['v-ravi', 'v-meera'], 900, 120);
      b.time(at(0, 9, 10)).respond(r, 'v-meera', true);
      return b.done('Two vendors interested');
    },
  },
  {
    id: 'expired',
    label: '3. Expiring and withdrawn offers',
    summary: 'One offer closes in 10 minutes (advance the clock), another can be withdrawn by Arth. Includes a very long office name.',
    build: () => {
      const b = S('expired');
      b.time(at(0, 8, 40)).round(T.AV2047, ['v-ravi', 'v-arjun'], 750, 60);
      b.time(at(0, 9)).round(T.AV2050, ['v-ravi', 'v-arjun'], 650, 180);
      return b.done('Expiring and withdrawn offers');
    },
  },
  {
    id: 'assigned',
    label: '4. Job just confirmed',
    summary: 'Ravi was just confirmed for AV-2041. Start work, visit office, collect, add photos.',
    build: () => {
      const b = S('assigned');
      b.time(at(0, 8, 30));
      const r = b.round(T.AV2041, ['v-ravi', 'v-meera'], 650, 60);
      b.respond(r, 'v-ravi', true).settle();
      b.time(at(0, 9, 20)).close(r);
      return b.done('Job confirmed');
    },
  },
  {
    id: 'qc_rework',
    label: '5. QC rework',
    summary: 'Arth rejected page 2 as blurry. Replace the photo, send again, then approve (or reject again) from the demo panel.',
    build: () => {
      const b = S('qc_rework');
      b.time(at(-1, 9));
      const j = b.assign(T.AV2035);
      b.time(at(-1, 10)).start(j).step(j, 'visit_office').time(at(-1, 11, 30)).step(j, 'collect_document').time(at(-1, 11, 50)).submit(j, 2).settle();
      b.time(at(0, 9, 10)).review(j, false, 'Page 2 is blurry. Please upload a clearer photo.');
      return b.done('QC rework');
    },
  },
  {
    id: 'blocker',
    label: '6. Blocker and extra fee',
    summary: 'Ravi is at the office. An extra fee request is waiting for Arth approval. Report "Office closed" too.',
    build: () => {
      const b = S('blocker');
      b.time(at(-1, 15));
      const j = b.assign(T.AV2038);
      b.time(at(0, 9)).start(j).time(at(0, 9, 15)).step(j, 'visit_office');
      b.w = must(
        raiseIssue(b.w, {
          jobId: j,
          vendorId: 'v-ravi',
          code: 'extra_fee_requested',
          note: 'Counter clerk says a search fee is needed for older records.',
          feeAmountINR: 120,
          requestId: rid(),
        }),
      ).world;
      b.settle();
      return b.done('Blocker and extra fee');
    },
  },
  {
    id: 'handover',
    label: '7. Handover',
    summary: 'Photos approved. Pack originals, report courier pickup, then confirm receipt and close from the demo panel.',
    build: () => {
      const b = S('handover');
      b.time(at(-1, 9));
      const j = b.assign(T.AV2041);
      b.time(at(-1, 10)).start(j).step(j, 'visit_office').step(j, 'collect_document').time(at(-1, 11)).submit(j, 2).settle();
      b.time(at(0, 9, 15)).review(j, true);
      return b.done('Handover');
    },
  },
  {
    id: 'offline',
    label: '8. No network',
    summary: 'Same as the fresh offer, but the connection is down. Try responding, then switch the network back online and retry.',
    build: () => {
      const w = SCENARIOS.find((s) => s.id === 'fresh_offer')!.build();
      w.scenarioId = 'offline';
      w.network = 'offline';
      return w;
    },
  },
  {
    id: 'reassignment',
    label: '9. Cancellation / reassignment',
    summary: 'Ravi is mid-job. Use the demo panel to cancel or reassign it, or use "Can\'t continue" in the job.',
    build: () => {
      const b = S('reassignment');
      b.time(at(-1, 12));
      const j = b.assign(T.AV2044, 'v-ravi', 900, ['v-meera', 'v-arjun']);
      b.time(at(0, 9)).start(j).step(j, 'visit_office').settle();
      return b.done('Reassignment');
    },
  },
];

export const DEFAULT_SCENARIO = 'full';

export function buildScenario(id: string): World {
  const def = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
  return def.build();
}
