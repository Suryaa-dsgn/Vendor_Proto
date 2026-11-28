import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  Buildings,
  ChatCircleText,
  FileText,
  Images,
  Info,
  Lifebuoy,
  ListChecks,
  ClockCounterClockwise,
  Prohibit,
  Wallet,
  WarningCircle,
} from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { hasOpenBlocker, nextAction, selectJob } from '@/domain/selectors';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { IssueStatus, StepId, VendorJob } from '@/domain/types';
import { formatDayTime, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import {
  CommandErrorNotice,
  DetailHeader,
  EmptyState,
  JobStatusBadge,
  KeyValue,
  Money,
  Notice,
  PhotoThumb,
  SampleTag,
} from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { Checklist, Timeline } from './parts';

export const ISSUE_STATUS_LABEL: Record<IssueStatus, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  sent: { label: 'Sent', tone: 'neutral' },
  under_review: { label: 'Arth reviewing', tone: 'neutral' },
  response_received: { label: 'Reply received', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
};

function Section({ icon: I, title, children, id }: { icon: React.ElementType; title: string; children: React.ReactNode; id?: string }) {
  return (
    <Card className="mt-4" id={id}>
      <h2 className="mb-3 flex items-center gap-2 text-[16px] font-semibold">
        <I size={20} aria-hidden /> {title}
      </h2>
      {children}
    </Card>
  );
}

export function useOwnJob() {
  const { jobId = '' } = useParams();
  return useWorld((w) => selectJob(w, w.activeVendorId, jobId));
}

export function JobNotFound() {
  return (
    <div>
      <DetailHeader title="Job not found" backTo="/work" backLabel="Back to My work" mobileOnlyBack />
      <EmptyState
        icon={Info}
        title="We couldn't find this job"
        body="It isn't assigned to you, or the link is wrong. Only jobs Arth confirmed for you are shown."
        action={
          <Button asChild variant="secondary">
            <Link to="/work">Go to My work</Link>
          </Button>
        }
      />
    </div>
  );
}

function RevokedJob({ job }: { job: VendorJob }) {
  return (
    <div>
      <DetailHeader title={job.serviceLabel} eyebrow={job.ref} backTo="/work" backLabel="Back to My work" mobileOnlyBack />
      <Notice tone={job.status === 'cancelled' ? 'danger' : 'neutral'} icon={Prohibit} title={job.status === 'cancelled' ? 'Job cancelled' : 'No longer assigned to you'} live="polite">
        {job.closedReason ?? 'This job is closed.'} You don't need to do anything. Job instructions and photos are no longer available to you.
      </Notice>
      <Card className="mt-4">
        <dl className="divide-y divide-border">
          <KeyValue label="Job">{job.ref}</KeyValue>
          <KeyValue label="Office">{job.officeLabel}</KeyValue>
          <KeyValue label="Status">
            <JobStatusBadge status={job.status} />
          </KeyValue>
        </dl>
      </Card>
      <Button asChild variant="secondary" className="mt-4">
        <Link to="/work">Back to My work</Link>
      </Button>
    </div>
  );
}

export function JobDetailPage() {
  const job = useOwnJob();
  const api = useApi();
  const clock = useWorld((w) => w.clock);
  const start = useCommand(api.startJob);
  const step = useCommand(api.markStep);
  const release = useCommand(api.cantContinue);
  const [startOpen, setStartOpen] = React.useState(false);
  const [releaseOpen, setReleaseOpen] = React.useState(false);
  const [releaseReason, setReleaseReason] = React.useState('Unwell');
  const lastStep = React.useRef<StepId | null>(null);

  React.useEffect(() => {
    if (job?.status === 'confirmed') api.acknowledgeJob(job.id).catch(() => undefined);
  }, [api, job?.id, job?.status]);

  if (!job) return <JobNotFound />;
  if (job.status === 'cancelled' || job.status === 'reassigned') return <RevokedJob job={job} />;

  const packet = job.approvedInstructionPacket!;
  const next = nextAction(job);
  const blocker = hasOpenBlocker(job);
  const replied = job.issues.find((i) => i.status === 'response_received');
  const nextConfirm = job.status === 'in_progress' ? job.steps.find((s) => s.kind === 'confirm' && !s.doneAt) : undefined;
  const latestReview = job.evidenceVersions.at(-1)?.review;
  const canRelease = !['handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status);
  const active = job.status !== 'completed';

  async function doStart() {
    const r = await start.run(job!.id);
    if (r.ok) {
      setStartOpen(false);
      toast.success('Work started', { description: 'Arth can now see that you have begun.' });
    }
  }
  async function doStep(id: StepId) {
    lastStep.current = id;
    const r = await step.run(job!.id, id);
    if (r.ok) toast.success(id === 'visit_office' ? 'Office visit recorded' : 'Document marked as collected');
  }
  async function doRelease() {
    const r = await release.run(job!.id, releaseReason);
    if (r.ok) {
      setReleaseOpen(false);
      toast('Arth has been told', { description: 'This job is no longer assigned to you.' });
    }
  }

  return (
    <div>
      <DetailHeader
        title={job.serviceLabel}
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            {job.ref} <JobStatusBadge status={job.status} />
          </span>
        }
        backTo="/work"
        backLabel="Back to My work"
        mobileOnlyBack
        right={
          active && (
            <Button asChild variant="secondary" size="sm" className="shrink-0">
              <Link to={`/work/${job.id}/issue/new`} aria-label="Need help? Report a problem">
                <Lifebuoy size={18} aria-hidden /> Help
              </Link>
            </Button>
          )
        }
      />

      {/* What to do next: one prominent action above the fold */}
      <section
        aria-labelledby="next-h"
        className={cn(
          'rounded-card p-5',
          job.status === 'changes_requested' ? 'bg-warning-soft' : job.status === 'completed' ? 'bg-success-soft' : 'bg-primary-soft',
        )}
      >
        <p className="text-label font-semibold uppercase tracking-wide text-muted-foreground">
          {job.status === 'completed' ? 'Status' : 'What to do next'}
        </p>
        <h2 id="next-h" className="mt-1 text-[20px] font-semibold leading-snug tracking-[-0.01em]">
          {next.title}
        </h2>
        <p className="mt-1 text-body">{next.explanation}</p>
        {job.status === 'changes_requested' && latestReview && (
          <p className="mt-2 text-label text-muted-foreground">
            From {latestReview.reviewer}, {formatDayTime(latestReview.reviewedAt, clock)} · version {job.evidenceVersions.length}
          </p>
        )}
        {nextConfirm && (
          <div className="mt-4">
            <CommandErrorNotice state={step.state} onRetry={() => lastStep.current && doStep(lastStep.current)} className="mb-3" />
            <Button size="lg" block className="sm:w-auto" onClick={() => doStep(nextConfirm.id)} loading={step.pending}>
              {nextConfirm.id === 'visit_office' ? 'I visited the office' : 'I collected the document'}
            </Button>
          </div>
        )}
        {next.cta && (
          <div className="mt-4">
            {'to' in next.cta ? (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={next.cta.to}>
                  {next.cta.label} <ArrowRight size={18} aria-hidden />
                </Link>
              </Button>
            ) : (
              <Button size="lg" block className="sm:w-auto" onClick={() => setStartOpen(true)}>
                {next.cta.label}
              </Button>
            )}
          </div>
        )}
      </section>

      {replied && (
        <Notice
          tone="warning"
          icon={ChatCircleText}
          title="Arth replied"
          className="mt-4"
          action={
            <Button asChild size="sm" variant="secondary">
              <Link to={`/work/${job.id}/issues/${replied.id}`}>Read reply</Link>
            </Button>
          }
        >
          About: {ISSUE_LABELS[replied.code]}
        </Notice>
      )}
      {blocker && !replied && (
        <Notice
          tone="neutral"
          icon={WarningCircle}
          title={`Waiting for Arth: ${ISSUE_LABELS[blocker.code]}`}
          className="mt-4"
          action={
            <Button asChild size="sm" variant="secondary">
              <Link to={`/work/${job.id}/issues/${blocker.id}`}>View request</Link>
            </Button>
          }
        >
          You reported a problem. You still own this job; Arth decides the next step and will reply here. Your due date is not changed unless Arth tells you.
        </Notice>
      )}

      <Section icon={ListChecks} title="Your steps">
        <Checklist steps={job.steps} clock={clock} />
        {active && (
          <p className="mt-4 text-label text-muted-foreground">
            Due {formatDayTime(job.dueISO, clock)} <SampleTag className="ml-1" />
          </p>
        )}
      </Section>

      <Section icon={Buildings} title="Office details">
        <dl className="divide-y divide-border">
          <KeyValue label="Office">{packet.officeName}</KeyValue>
          <KeyValue label="Address">{packet.officeAddressLine}</KeyValue>
          <KeyValue label="Where to go">{packet.counter}</KeyValue>
          <KeyValue label="Office hours">{packet.officeHours}</KeyValue>
        </dl>
      </Section>

      <Section icon={FileText} title="Documents and details you need">
        <p className="font-medium">{packet.whatToCollect}</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-body">
          {packet.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <dl className="mt-3 divide-y divide-border rounded-[12px] bg-surface px-3.5">
          {packet.permittedReferences.map((r) => (
            <KeyValue key={r.label} label={r.label}>
              <span className="tabular inline-flex flex-wrap items-center gap-2">
                {r.value} <SampleTag />
              </span>
            </KeyValue>
          ))}
        </dl>
        <p className="mt-3 text-label text-muted-foreground">{packet.usageNote}</p>
      </Section>

      {job.evidenceVersions.length > 0 && (
        <Section icon={Images} title="Photos sent to Arth">
          <ul className="space-y-4">
            {[...job.evidenceVersions].reverse().map((v) => (
              <li key={v.version}>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-label">
                  <span className="font-semibold">Version {v.version}</span>
                  <span className="text-muted-foreground">sent {formatDayTime(v.submittedAt, clock)}</span>
                  {v.review ? (
                    <Badge tone={v.review.decision === 'approved' ? 'success' : 'warning'}>
                      {v.review.decision === 'approved' ? 'Approved' : 'Changes requested'}
                    </Badge>
                  ) : (
                    <Badge>Waiting for review</Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {v.files.map((f, idx) => (
                    <PhotoThumb
                      key={f.id}
                      file={{ ...f, label: f.label ?? `Page ${idx + 1}` }}
                      blurry={v.review?.decision === 'rejected_with_reason' && /page 2/i.test(v.review.reason ?? '') && idx === 1}
                      className="h-[104px] w-[78px]"
                    />
                  ))}
                </div>
                {v.review?.reason && <p className="mt-2 text-body">“{v.review.reason}”</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section icon={Wallet} title="Payment and approved expenses">
        <Money amount={job.agreedPayoutINR} label="Agreed payout" />
        <p className="mt-1 text-label text-muted-foreground">This is the agreed amount for this job, not a payment record. Payout settlement is not part of this prototype.</p>
        <p className="mt-3 text-body">{packet.approvedExpenses}</p>
        {job.issues
          .filter((i) => i.fee)
          .map((i) => (
            <p key={i.id} className="mt-2 flex flex-wrap items-center gap-2 text-body">
              Extra fee request {formatINR(i.fee!.amountINR)} <SampleTag />
              <Badge tone={i.fee!.decision === 'approved' ? 'success' : i.fee!.decision === 'declined' ? 'danger' : 'warning'}>
                {i.fee!.decision === 'pending' ? 'Needs Arth approval' : i.fee!.decision === 'approved' ? 'Approved by Arth' : 'Not approved'}
              </Badge>
            </p>
          ))}
      </Section>

      <Section icon={ClockCounterClockwise} title="Updates">
        <Timeline events={job.eventLog} clock={clock} />
      </Section>

      <Section icon={Lifebuoy} title="Need help?" id="help">
        {active ? (
          <>
            <p className="text-body text-muted-foreground">Office closed, document missing or an extra fee? Tell Arth here. You don't need to call.</p>
            <Button asChild variant="secondary" className="mt-3 w-full sm:w-auto">
              <Link to={`/work/${job.id}/issue/new`}>Report a problem</Link>
            </Button>
          </>
        ) : (
          <p className="text-body text-muted-foreground">This job is finished. For questions, use Help in Account.</p>
        )}
        {job.issues.length > 0 && (
          <ul className="mt-4 divide-y divide-border border-t border-border">
            {job.issues.map((i) => (
              <li key={i.id}>
                <Link to={`/work/${job.id}/issues/${i.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:text-primary">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{ISSUE_LABELS[i.code]}</span>
                    <span className="text-label text-muted-foreground">
                      {i.ref} · {formatDayTime(i.createdAt, clock)}
                    </span>
                  </span>
                  <Badge tone={ISSUE_STATUS_LABEL[i.status].tone}>{ISSUE_STATUS_LABEL[i.status].label}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {canRelease && (
          <div className="mt-5 border-t border-border pt-4">
            <Button variant="link" className="text-destructive" onClick={() => setReleaseOpen(true)}>
              I can't continue with this job
            </Button>
          </div>
        )}
      </Section>

      <Sheet open={startOpen} onOpenChange={setStartOpen}>
        <SheetContent title="Start work?" description="Arth will see that you have started this job.">
          <ul className="space-y-3 text-body">
            <li className="flex gap-2">
              <ListChecks size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                Finish by <strong>{formatDayTime(job.dueISO, clock)}</strong> <SampleTag />
              </span>
            </li>
            <li className="flex gap-2">
              <FileText size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{packet.usageNote}</span>
            </li>
          </ul>
          <CommandErrorNotice state={start.state} onRetry={doStart} className="mt-4" />
          <Button block size="lg" className="mt-5" onClick={doStart} loading={start.pending}>
            Start work
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={releaseOpen} onOpenChange={setReleaseOpen}>
        <SheetContent
          title="Can't continue with this job?"
          description="Arth will give this job to someone else. You will lose access to the job details. This can't be undone."
        >
          <fieldset>
            <legend className="mb-2 text-[14px] font-medium">Reason</legend>
            <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
              {['Unwell', 'Family emergency', 'Too far now', 'Other work came up'].map((r) => (
                <label
                  key={r}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center justify-center rounded-btn border px-3 text-center text-[15px] font-medium',
                    releaseReason === r ? 'border-primary bg-primary-soft text-primary' : 'border-[var(--border-strong)]',
                  )}
                >
                  <input type="radio" name="release" className="sr-only" checked={releaseReason === r} onChange={() => setReleaseReason(r)} />
                  {r}
                </label>
              ))}
            </div>
          </fieldset>
          <CommandErrorNotice state={release.state} onRetry={doRelease} className="mt-4" />
          <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
            <Button variant="destructive" size="lg" className="flex-1" onClick={doRelease} loading={release.pending}>
              Release job
            </Button>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setReleaseOpen(false)}>
              Keep the job
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
