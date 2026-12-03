/**
 * DEV-ONLY prototype controls. Simulates Ops/system decisions for demos.
 * "Prototype controls — not part of vendor UI". Never ship this as an Ops experience.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Flask, X } from '@phosphor-icons/react';
import { useStore, useWorld } from '@/app/store-context';
import { DEMO_OPEN_EVENT } from '@/app/env';
import { respondToOffer } from '@/domain/vendorService';
import { JOB_STATUS_LABEL } from '@/domain/selectors';
import type { CaptureSimulation, NetworkMode, Result, World } from '@/domain/types';
import { EXCEPTION_LABELS } from '@/domain/workflows';
import { formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { REJECTION_PRESETS, REPLY_PRESETS, STEP_REJECTION_PRESETS, annexeFor } from '@/mock/fixtures';
import {
  OPS,
  advanceClock,
  cancelOrReassign,
  closeRoundAndSelect,
  expireRound,
  opsCompleteJob,
  opsConfirmPhysicalReceipt,
  opsDecideFee,
  opsDecideStepException,
  opsReviewStepEvidence,
  setCaptureSimulation,
  opsMarkIssueReviewing,
  opsMarkConversationRead,
  opsSendJobMessage,
  setAutoReply,
  opsReplyToIssue,
  opsResolveIssue,
  opsReviewEvidence,
  opsStartReview,
  setNetwork,
  switchPersona,
  withdrawRound,
} from '@/mock/ops';
import { SCENARIOS } from '@/mock/scenarios';

const ARTH_MESSAGE_PRESETS = [
  'Hi, this is Arth Operations. How is it going at the office?',
  'Reminder: the counter closes for lunch at 1:30 PM.',
  'Please check the job page: we updated the office directions.',
];
import * as Dialog from '@radix-ui/react-dialog';

function useOps() {
  const store = useStore();
  return React.useCallback(
    (fn: (w: World) => Result<unknown>, success?: string) => {
      const r = fn(store.getSnapshot());
      if (!r.ok) {
        toast.error(`Demo: ${r.message}`);
        return false;
      }
      store.setWorld(r.world);
      if (success) toast(`Demo: ${success}`);
      return true;
    },
    [store],
  );
}

function Btn({ children, onClick, tone = 'default' }: { children: React.ReactNode; onClick: () => void; tone?: 'default' | 'good' | 'bad' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'min-h-10 rounded-[8px] border px-3 py-1.5 text-left text-[13px] font-medium',
        tone === 'good' && 'border-success/40 text-success hover:bg-success-soft',
        tone === 'bad' && 'border-destructive/40 text-destructive hover:bg-destructive-soft',
        tone === 'default' && 'border-[var(--border-strong)] hover:bg-surface',
      )}
    >
      {children}
    </button>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-dashed border-[var(--border-strong)] py-4">
      <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

export function DemoPanel() {
  const store = useStore();
  const w = useWorld();
  const run = useOps();
  const [reason, setReason] = React.useState(REJECTION_PRESETS[0]);
  const [latency, setLatency] = React.useState(store.latencyMs);
  const name = (id: string) => w.vendors.find((v) => v.id === id)?.name ?? id;
  const openRounds = w.rounds.filter((r) => r.status === 'open');
  const activeJobs = w.jobs.filter((j) => !['completed', 'cancelled', 'reassigned'].includes(j.status));

  return (
    <div className="text-[14px]">
      <p className="rounded-[10px] border border-dashed border-warning/50 bg-warning-soft p-3 text-[13px] text-warning">
        <strong>Prototype controls: not part of the vendor UI.</strong> These buttons simulate Arth Ops and the dispatch system so the vendor journeys can be demonstrated. They
        are not a design for an Ops console.
      </p>

      <Block title="Scenario">
        <select
          aria-label="Choose scenario"
          className="h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-background px-2"
          value={w.scenarioId}
          onChange={(e) => {
            store.loadScenario(e.target.value);
            toast('Demo: scenario loaded');
          }}
        >
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <p className="mt-2 text-[13px] text-muted-foreground">{SCENARIOS.find((s) => s.id === w.scenarioId)?.summary}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn onClick={() => store.loadScenario(w.scenarioId)}>Reset sample data</Btn>
          <Btn onClick={() => store.setWorld({ ...store.getSnapshot(), signedIn: false, onboarded: false })}>Show first-run sign-in</Btn>
        </div>
      </Block>

      <Block title="Persona and environment">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted-foreground">View as:</span>
          {w.vendors.map((v) => (
            <Btn key={v.id} onClick={() => run((x) => switchPersona(x, OPS, v.id), `now viewing as ${v.name}`)}>
              {v.id === w.activeVendorId ? '● ' : ''}
              {v.name}
            </Btn>
          ))}
        </div>
        <p className="mt-3 text-[13px]">
          Mock server time: <strong>{formatDayTime(w.clock, w.clock)}</strong>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn onClick={() => run((x) => advanceClock(x, OPS, 15), 'clock +15 min')}>Advance clock 15 min</Btn>
          <Btn onClick={() => run((x) => advanceClock(x, OPS, 60), 'clock +1 h')}>+1 hour</Btn>
          <Btn onClick={() => run((x) => advanceClock(x, OPS, 60 * 24), 'clock +1 day')}>+1 day</Btn>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-muted-foreground">Network:</span>
          {(['online', 'flaky', 'offline'] as NetworkMode[]).map((m) => (
            <Btn key={m} onClick={() => run((x) => setNetwork(x, OPS, m), `network ${m}`)}>
              {w.network === m ? '● ' : ''}
              {m === 'flaky' ? 'flaky (ack lost)' : m}
            </Btn>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-[13px]">
          Server delay
          <input
            type="range"
            min={0}
            max={2500}
            step={250}
            value={latency}
            onChange={(e) => {
              store.latencyMs = Number(e.target.value);
              setLatency(store.latencyMs);
            }}
          />
          <span className="tabular w-14">{latency} ms</span>
        </label>
      </Block>

      <Block title="Field proof capture (simulation)">
        <label className="flex min-h-10 items-center gap-2 text-[13px] font-medium">
          <input
            type="checkbox"
            checked={w.simulation.enabled}
            onChange={(e) => run((x) => setCaptureSimulation(x, OPS, { enabled: e.target.checked }))}
            className="h-5 w-5 accent-[var(--warning)]"
          />
          Simulated camera and location
        </label>
        <p className="text-[13px] text-muted-foreground">
          {w.simulation.enabled
            ? 'The camera screen shows a SIMULATION banner and generates fake photos and readings. Records are marked "Simulated".'
            : 'Off: the real browser camera and GPS are used. Demo offices are fictional (near 0°, 0°), so real locations will show "mismatch" by design.'}
        </p>
        {w.simulation.enabled && (
          <>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Location:</span>
              {(
                [
                  ['match', 'At the office'],
                  ['mismatch', '2 km away'],
                  ['poor_accuracy', 'Poor accuracy'],
                  ['denied', 'Permission denied'],
                  ['unavailable', 'GPS off'],
                  ['timeout', 'Timeout'],
                ] as [CaptureSimulation['location'], string][]
              ).map(([k, label]) => (
                <Btn key={k} onClick={() => run((x) => setCaptureSimulation(x, OPS, { location: k }), `location: ${label}`)}>
                  {w.simulation.location === k ? '● ' : ''}
                  {label}
                </Btn>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted-foreground">Camera:</span>
              {(
                [
                  ['ok', 'Works'],
                  ['denied', 'Permission denied'],
                  ['unavailable', 'No camera'],
                ] as [CaptureSimulation['camera'], string][]
              ).map(([k, label]) => (
                <Btn key={k} onClick={() => run((x) => setCaptureSimulation(x, OPS, { camera: k }), `camera: ${label}`)}>
                  {w.simulation.camera === k ? '● ' : ''}
                  {label}
                </Btn>
              ))}
            </div>
          </>
        )}
      </Block>

      <Block title="Messages (simulated Arth Operations)">
        <label className="flex min-h-10 items-center gap-2 text-[13px] font-medium">
          <input type="checkbox" checked={w.autoReply} onChange={(e) => run((x) => setAutoReply(x, OPS, e.target.checked))} className="h-5 w-5 accent-[var(--warning)]" />
          Auto-reply to vendor messages
        </label>
        <p className="text-[13px] text-muted-foreground">
          Canned replies only. They point the vendor to the proper step or request and never approve anything. Calls are not simulated: Call Arth only opens the phone dialer.
        </p>
        {activeJobs
          .filter((j) => j.vendorId === w.activeVendorId)
          .map((j) => (
            <div key={j.id} className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium">{j.ref}:</span>
              <Btn onClick={() => run((x) => opsSendJobMessage(x, OPS, j.id, ARTH_MESSAGE_PRESETS[j.conversation.messages.length % ARTH_MESSAGE_PRESETS.length]), 'message sent')}>
                Send Arth message
              </Btn>
              <Btn onClick={() => run((x) => opsMarkConversationRead(x, OPS, j.id), 'marked seen')}>Mark seen by Arth</Btn>
            </div>
          ))}
      </Block>

      <Block title="Dispatch rounds (open)">
        {openRounds.length === 0 && <p className="text-[13px] text-muted-foreground">No open rounds.</p>}
        {openRounds.map((r) => {
          const offers = w.offers.filter((o) => o.roundId === r.id);
          const pending = offers.find((o) => (o.status === 'delivered' || o.status === 'viewed') && o.recipientVendorId !== w.activeVendorId);
          return (
            <div key={r.id} className="mb-3 rounded-[10px] border border-border p-3">
              <p className="font-semibold">
                {r.template.ref} · {r.template.serviceLabel}
              </p>
              <p className="text-[13px] text-muted-foreground">Responses close {formatDayTime(r.expiresAt, w.clock)}</p>
              <ul className="my-2 text-[13px]">
                {offers.map((o) => (
                  <li key={o.id}>
                    {name(o.recipientVendorId)}: <strong>{o.status}</strong>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                {pending && (
                  <Btn
                    onClick={() =>
                      run(
                        (x) => respondToOffer(x, { offerId: pending.id, vendorId: pending.recipientVendorId, available: true, requestId: `demo-${Date.now()}` }),
                        `${name(pending.recipientVendorId)} said available`,
                      )
                    }
                  >
                    Simulate {name(pending.recipientVendorId)} available
                  </Btn>
                )}
                <Btn tone="good" onClick={() => run((x) => closeRoundAndSelect(x, OPS, r.id), 'round closed, one winner chosen')}>
                  Close round and pick winner
                </Btn>
                <Btn onClick={() => run((x) => expireRound(x, OPS, r.id), 'round expired')}>Expire</Btn>
                <Btn tone="bad" onClick={() => run((x) => withdrawRound(x, OPS, r.id), 'offer withdrawn')}>
                  Withdraw offer
                </Btn>
              </div>
            </div>
          );
        })}
      </Block>

      <Block title="Jobs (simulate Arth review, receipt, closeout)">
        <label className="mb-3 block text-[13px]">
          Rejection reason shown to vendor
          <select className="mt-1 h-10 w-full rounded-[8px] border border-[var(--border-strong)] bg-background px-2" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REJECTION_PRESETS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {activeJobs.length === 0 && <p className="text-[13px] text-muted-foreground">No active jobs.</p>}
        {activeJobs.map((j) => (
          <div key={j.id} className="mb-3 rounded-[10px] border border-border p-3">
            <p className="font-semibold">
              {j.ref} · {name(j.vendorId)}
            </p>
            <p className="text-[13px] text-muted-foreground">
              {j.status} ({JOB_STATUS_LABEL[j.status]})
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {j.status === 'evidence_submitted' && <Btn onClick={() => run((x) => opsStartReview(x, OPS, j.id), 'review started')}>Start review</Btn>}
              {(j.status === 'evidence_submitted' || j.status === 'under_ops_review') && (
                <>
                  <Btn tone="good" onClick={() => run((x) => opsReviewEvidence(x, OPS, { jobId: j.id, approve: true }), 'photos approved')}>
                    Approve photos
                  </Btn>
                  <Btn tone="bad" onClick={() => run((x) => opsReviewEvidence(x, OPS, { jobId: j.id, approve: false, reason }), 'changes requested')}>
                    Request changes
                  </Btn>
                </>
              )}
              {j.status === 'handed_to_arth' && (
                <Btn tone="good" onClick={() => run((x) => opsConfirmPhysicalReceipt(x, OPS, j.id), 'receipt confirmed')}>
                  Confirm received by Arth
                </Btn>
              )}
              {j.status === 'awaiting_arth_closeout' && (
                <Btn tone="good" onClick={() => run((x) => opsCompleteJob(x, OPS, j.id), 'job closed')}>
                  Close job (completed)
                </Btn>
              )}
              {!['handed_to_arth', 'awaiting_arth_closeout'].includes(j.status) && (
                <>
                  <Btn tone="bad" onClick={() => run((x) => cancelOrReassign(x, OPS, { jobId: j.id, mode: 'reassign' }), 'job reassigned, new round opened')}>
                    Reassign
                  </Btn>
                  <Btn tone="bad" onClick={() => run((x) => cancelOrReassign(x, OPS, { jobId: j.id, mode: 'cancel' }), 'job cancelled')}>
                    Cancel job
                  </Btn>
                </>
              )}
            </div>
            {j.stepExceptions
              .filter((e) => e.status === 'requested')
              .map((e) => (
                <div key={e.id} className="mt-3 rounded-[8px] bg-warning-soft p-2">
                  <p className="text-[13px] font-medium">
                    {e.ref}: {j.steps.find((s) => s.id === e.stepId)?.label} · {EXCEPTION_LABELS[e.code]}
                  </p>
                  {e.note && <p className="text-[12.5px] text-muted-foreground">“{e.note}”</p>}
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <Btn
                      tone="good"
                      onClick={() =>
                        run(
                          (x) =>
                            opsDecideStepException(x, OPS, {
                              jobId: j.id,
                              exceptionId: e.id,
                              approve: true,
                              alternateLocation: e.code === 'wrong_office' && j.approvedInstructionPacket ? annexeFor(j.approvedInstructionPacket.officeLocation) : undefined,
                            }),
                          'exception approved',
                        )
                      }
                    >
                      {e.code === 'wrong_office' ? 'Approve alternate office' : 'Approve exception'}
                    </Btn>
                    <Btn tone="bad" onClick={() => run((x) => opsDecideStepException(x, OPS, { jobId: j.id, exceptionId: e.id, approve: false }), 'exception declined')}>
                      Decline
                    </Btn>
                  </div>
                </div>
              ))}
            {j.stepEvidence
              .filter((e) => e.review.status === 'pending' && e.stepId !== 'add_proof')
              .map((e) => (
                <div key={e.id} className="mt-3 rounded-[8px] bg-surface p-2">
                  <p className="text-[13px] font-medium">
                    {e.stepId} proof v{e.version} · {e.location.outcome}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <Btn tone="good" onClick={() => run((x) => opsReviewStepEvidence(x, OPS, { jobId: j.id, evidenceId: e.id, approve: true }), 'step proof approved')}>
                      Approve proof
                    </Btn>
                    <Btn tone="bad" onClick={() => run((x) => opsReviewStepEvidence(x, OPS, { jobId: j.id, evidenceId: e.id, approve: false, remarks: STEP_REJECTION_PRESETS[0] }), 'new photo requested')}>
                      Request new photo
                    </Btn>
                  </div>
                </div>
              ))}
            {j.issues
              .filter((i) => i.status !== 'resolved')
              .map((i) => (
                <div key={i.id} className="mt-3 rounded-[8px] bg-surface p-2">
                  <p className="text-[13px] font-medium">
                    {i.ref}: {i.code} ({i.status})
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {i.status === 'sent' && <Btn onClick={() => run((x) => opsMarkIssueReviewing(x, OPS, j.id, i.id), 'issue under review')}>Mark reviewing</Btn>}
                    {i.fee?.decision === 'pending' ? (
                      <>
                        <Btn tone="good" onClick={() => run((x) => opsDecideFee(x, OPS, j.id, i.id, true), 'fee approved')}>
                          Approve fee
                        </Btn>
                        <Btn tone="bad" onClick={() => run((x) => opsDecideFee(x, OPS, j.id, i.id, false), 'fee declined')}>
                          Decline fee
                        </Btn>
                      </>
                    ) : (
                      <Btn onClick={() => run((x) => opsReplyToIssue(x, OPS, j.id, i.id, REPLY_PRESETS[i.messages.length % REPLY_PRESETS.length]), 'reply sent')}>
                        Send sample reply
                      </Btn>
                    )}
                    <Btn onClick={() => run((x) => opsResolveIssue(x, OPS, j.id, i.id), 'issue resolved')}>Resolve</Btn>
                  </div>
                </div>
              ))}
          </div>
        ))}
      </Block>

      <Block title="Synthetic event log (demo only)">
        <ol className="max-h-64 space-y-1.5 overflow-y-auto text-[12.5px]">
          {w.demoLog.map((l) => (
            <li key={l.id}>
              <span className="tabular text-muted-foreground">{formatDayTime(l.at, w.clock)}</span> · {l.text}
            </li>
          ))}
        </ol>
      </Block>
    </div>
  );
}

/** Drawer over the vendor app (so reviewers can act as Ops while watching the vendor screen). */
export function DemoDock() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener(DEMO_OPEN_EVENT, h);
    return () => window.removeEventListener(DEMO_OPEN_EVENT, h);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <Dialog.Portal>
        <Dialog.Content
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-y-0 right-0 z-[55] flex w-[min(420px,100vw)] flex-col border-l-2 border-dashed border-warning/60 bg-background shadow-raised focus:outline-none"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <Flask size={20} className="text-warning" aria-hidden />
            <Dialog.Title className="flex-1 font-semibold">Prototype controls</Dialog.Title>
            <Link to="/demo" className="text-[13px] font-medium text-primary" onClick={() => setOpen(false)}>
              Full page
            </Link>
            <Dialog.Close className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface" aria-label="Close prototype controls">
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Simulated Ops controls for demos. Not part of the vendor app.</Dialog.Description>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3">
            <DemoPanel />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DemoPage() {
  return (
    <div className="mx-auto max-w-[760px] px-4 py-6">
      <div className="mb-4 flex items-center gap-3">
        <Flask size={24} className="text-warning" aria-hidden />
        <h1 className="flex-1 text-[24px] font-semibold">Prototype controls</h1>
        <Link to="/work" className="text-[14px] font-semibold text-primary">
          Back to vendor app
        </Link>
      </div>
      <DemoPanel />
    </div>
  );
}
