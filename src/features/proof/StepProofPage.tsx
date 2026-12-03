/**
 * /work/:jobId/proof/:stepId
 * Opens the full-screen camera for one field step. Deep-linkable from notifications.
 */
import * as React from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Info, WarningCircle } from '@phosphor-icons/react';
import { useApi } from '@/app/store-context';
import { flaggedPages } from '@/domain/selectors';
import { effectiveVerification, latestEvidence, openException, stepPhase } from '@/domain/verification';
import { EXCEPTION_LABELS } from '@/domain/workflows';
import type { EvidenceFileMeta, ExceptionCode, ProofCapture, StepId, VendorJob, WorkStep } from '@/domain/types';
import { SUBJECT_NAME } from '@/lib/strings';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CommandErrorNotice, DetailHeader, Notice } from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { JobNotFound, useOwnJob } from '../jobs/JobDetailPage';
import { FieldCapture, RevokedCapture, type CaptureSlot } from './FieldCapture';

/** Pages carried over from the reviewed version keep a recognisable id, so the server can tell them apart. */
const keptId = (orig: EvidenceFileMeta) => `${orig.id}~kept`;

export function ExceptionSheet({ job, step, open, onOpenChange }: { job: VendorJob; step: WorkStep; open: boolean; onOpenChange: (o: boolean) => void }) {
  const api = useApi();
  const cmd = useCommand(api.requestStepException);
  const [code, setCode] = React.useState<ExceptionCode | null>(null);
  const [note, setNote] = React.useState('');
  const pending = openException(job, step.id);
  async function send() {
    if (!code) return;
    const r = await cmd.run(job.id, step.id, code, note);
    if (r.ok) {
      onOpenChange(false);
      toast.success('Sent to Arth', { description: 'Arth will decide and reply in the app. Nothing is skipped until Arth approves.' });
    }
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={`Problem with "${step.label}"?`} description="Tell Arth what is stopping the photo or location. Arth decides what to do. The step stays open until then.">
        {pending ? (
          <Notice icon={Info} title="Already sent to Arth">
            {EXCEPTION_LABELS[pending.code]}. Waiting for Arth's decision.
          </Notice>
        ) : (
          <>
            <fieldset>
              <legend className="mb-2 text-[14px] font-medium">What is happening?</legend>
              <div className="grid grid-cols-1 gap-2">
                {step.exceptionReasons.map((c) => (
                  <label
                    key={c}
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center rounded-btn border px-4 text-[15px] font-medium',
                      code === c ? 'border-primary bg-primary-soft text-primary' : 'border-[var(--border-strong)] hover:bg-surface',
                    )}
                  >
                    <input type="radio" name="exception" className="sr-only" checked={code === c} onChange={() => setCode(c)} />
                    {EXCEPTION_LABELS[c]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-4">
              <Label htmlFor="ex-note">Note (optional)</Label>
              <Textarea id="ex-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did the office say?" maxLength={300} />
            </div>
            <CommandErrorNotice state={cmd.state} onRetry={send} className="mt-4" />
            <Button block size="lg" className="mt-4" disabled={!code} onClick={send} loading={cmd.pending}>
              Send to Arth
            </Button>
          </>
        )}
        <p className="mt-4 text-center text-label">
          <Link to={`/work/${job.id}/issue/new?step=${step.id}`} className="font-semibold text-primary underline-offset-4 hover:underline" onClick={() => onOpenChange(false)}>
            Something else? Report a problem
          </Link>
        </p>
      </SheetContent>
    </Sheet>
  );
}

function NotNow({ job, title, children }: { job: VendorJob; title: string; children: React.ReactNode }) {
  const back = `/work/${job.id}`;
  return (
    <div>
      <DetailHeader title={title} eyebrow={`${job.ref} · ${job.serviceLabel}`} backTo={back} backLabel="Back to job" />
      <Notice
        icon={WarningCircle}
        title="Nothing to capture here right now"
        action={
          <Button asChild variant="secondary">
            <Link to={back}>Back to job</Link>
          </Button>
        }
      >
        {children}
      </Notice>
    </div>
  );
}

export function StepProofPage() {
  const job = useOwnJob();
  const { stepId = '' } = useParams();
  if (!job) return <JobNotFound />;
  if (stepId === 'hand_over') return <Navigate to={`/work/${job.id}/handover`} replace />;
  if (stepId === 'add_proof') return <DocumentProof job={job} />;
  return <FieldStepProof job={job} stepId={stepId as StepId} />;
}

/** Arrival / collection proof. */
function FieldStepProof({ job, stepId }: { job: VendorJob; stepId: StepId }) {
  const api = useApi();
  const navigate = useNavigate();
  const cmd = useCommand(api.submitStepProof);
  const [exOpen, setExOpen] = React.useState(false);
  const [revokedDuring, setRevokedDuring] = React.useState(false);
  const step = job.steps.find((s) => s.id === stepId);
  const revoked = job.status === 'cancelled' || job.status === 'reassigned';
  React.useEffect(() => {
    if (revoked) setRevokedDuring(true);
  }, [revoked]);

  if (revokedDuring || revoked) {
    return <RevokedCapture onClose={() => navigate('/work')} />;
  }
  if (!step || !step.verification || step.actor !== 'vendor') return <NotNow job={job} title="Proof">This step does not need a photo.</NotNow>;
  const phase = stepPhase(job, step);
  if (!['current', 'blocked', 'changes_requested'].includes(phase) || job.status !== 'in_progress') {
    return (
      <NotNow job={job} title={step.label}>
        {phase === 'upcoming' ? 'Finish the earlier steps first.' : job.status !== 'in_progress' ? 'Start work first.' : 'Proof for this step is already recorded.'}
      </NotNow>
    );
  }
  const eff = effectiveVerification(job, step)!;
  const latest = latestEvidence(job, step.id);
  const remarks = latest?.review.status === 'changes_requested' ? latest.review.remarks : undefined;
  const back = `/work/${job.id}`;

  async function submit(capture: ProofCapture) {
    const r = await cmd.run(job.id, step!.id, capture);
    if (r.ok) {
      toast.success('Proof recorded', { description: `${step!.label}: Arth has received your ${eff.v.photo.required ? 'photo and ' : ''}location.` });
      navigate(back);
    }
    return r.ok;
  }

  return (
    <>
      <FieldCapture
        title={eff.v.photo.required ? SUBJECT_NAME[eff.v.photo.subject] : step.label}
        verification={eff.v}
        waived={eff.waived}
        slots={eff.v.photo.required ? [{ label: SUBJECT_NAME[eff.v.photo.subject], flagged: !!remarks }] : []}
        remarks={remarks}
        submitLabel={eff.v.photo.required ? 'Submit proof' : 'Submit location'}
        command={cmd}
        onSubmit={submit}
        onClose={() => navigate(back)}
        onReportProblem={() => setExOpen(true)}
        directions={eff.v.location.expected?.directions}
      />
      <ExceptionSheet job={job} step={step} open={exOpen} onOpenChange={setExOpen} />
    </>
  );
}

/** Document pages (add_proof). First submission and targeted rework. */
function DocumentProof({ job }: { job: VendorJob }) {
  const api = useApi();
  const navigate = useNavigate();
  const cmd = useCommand(api.submitEvidence);
  const [exOpen, setExOpen] = React.useState(false);
  const [revokedDuring, setRevokedDuring] = React.useState(false);
  const revoked = job.status === 'cancelled' || job.status === 'reassigned';
  React.useEffect(() => {
    if (revoked) setRevokedDuring(true);
  }, [revoked]);

  const step = job.steps.find((s) => s.id === 'add_proof');
  const packet = job.approvedInstructionPacket;
  const back = `/work/${job.id}`;
  const stableSlots = React.useMemo<CaptureSlot[]>(() => {
    if (!step?.verification) return [];
    const rework = job.status === 'changes_requested' ? job.evidenceVersions.at(-1) : undefined;
    if (rework) {
      const flagged = flaggedPages(job);
      const total = Math.max(rework.files.length, packet?.expectedPages ?? 0);
      return Array.from({ length: total }, (_, i) => {
        const f = rework.files[i];
        const label = `Page ${i + 1}`;
        return flagged.includes(i + 1) || !f ? { label, flagged: true } : { label, kept: { ...f, id: keptId(f), label: undefined }, keptVersion: rework.version };
      });
    }
    return (step.verification.photo.shotLabels ?? ['Page 1']).map((label) => ({ label }));
    // Slots are fixed when the capture opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id, job.evidenceVersions.length]);

  if (revokedDuring || revoked) {
    return <RevokedCapture onClose={() => navigate('/work')} />;
  }
  if (!packet || !step?.verification) return <JobNotFound />;
  if (job.status === 'evidence_submitted' || job.status === 'under_ops_review') {
    return <NotNow job={job} title={step.label}>Your photos were submitted. Arth is checking them. We'll tell you if anything needs fixing.</NotNow>;
  }
  const preDone = step.prerequisites.every((id) => job.steps.find((s) => s.id === id)?.doneAt);
  const allowed = job.status === 'changes_requested' || (job.status === 'in_progress' && preDone);
  if (!allowed) {
    return (
      <NotNow job={job} title={step.label}>
        {['qc_approved', 'physical_handover_pending', 'handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status)
          ? 'Arth already approved the photos for this job.'
          : 'Finish the earlier steps first.'}
      </NotNow>
    );
  }
  const eff = effectiveVerification(job, step)!;
  const rework = job.status === 'changes_requested' ? job.evidenceVersions.at(-1) : undefined;

  async function submit(capture: ProofCapture) {
    const labelled = capture.photos.map((f, i) => ({ ...f, label: `Page ${i + 1}` }));
    const r = await cmd.run(job.id, labelled, true, { mode: capture.mode, photoCapturedAt: capture.photoCapturedAt, location: capture.location });
    if (r.ok) {
      toast.success('Sent to Arth for review', { description: 'You can track the result on the job page.' });
      navigate(back);
    }
    return r.ok;
  }

  return (
    <>
      <FieldCapture
        title={rework ? 'Retake photos' : SUBJECT_NAME[eff.v.photo.subject]}
        verification={eff.v}
        waived={eff.waived}
        slots={stableSlots}
        extendable={!rework}
        remarks={rework?.review?.reason}
        submitLabel={rework ? 'Send again' : 'Submit for Arth review'}
        command={cmd}
        onSubmit={submit}
        onClose={() => navigate(back)}
        onReportProblem={() => setExOpen(true)}
        directions={eff.v.location.expected?.directions}
      />
      <ExceptionSheet job={job} step={step} open={exOpen} onOpenChange={setExOpen} />
    </>
  );
}
