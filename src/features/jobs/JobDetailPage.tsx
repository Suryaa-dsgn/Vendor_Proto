import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  Buildings,
  Camera,
  ChatCircleText,
  CheckCircle,
  ClockCounterClockwise,
  FileText,
  HourglassMedium,
  Images,
  Info,
  Lifebuoy,
  ListChecks,
  Package,
  PersonSimpleWalk,
  Play,
  Prohibit,
  SealCheck,
  Truck,
  Wallet,
  WarningCircle,
} from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { flaggedPages, hasOpenBlocker, journey, nextAction, pagesLabel, selectJob } from '@/domain/selectors';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { EvidenceSubmission, IssueStatus, StepId, VendorJob } from '@/domain/types';
import { formatDayTime, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CommandErrorNotice, DetailHeader, EmptyState, Notice, PhotoThumb } from '@/components/patterns';
import { Disclosure, DisclosureGroup, Hero, InfoList, StageList } from '@/components/layout';
import { useCommand } from '@/components/use-command';
import { DueText, Timeline } from './parts';

export const ISSUE_STATUS_LABEL: Record<IssueStatus, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  sent: { label: 'Sent', tone: 'neutral' },
  under_review: { label: 'Arth reviewing', tone: 'neutral' },
  response_received: { label: 'Reply received', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
};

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

/** Job context that stays the same in every state: short service name, area, reference. */
function JobHeader({ job, right }: { job: VendorJob; right?: React.ReactNode }) {
  return (
    <DetailHeader
      title={job.serviceLabel}
      eyebrow={
        <span className="tabular">
          {job.ref} · {job.broadArea}
        </span>
      }
      backTo="/work"
      backLabel="Back to My work"
      mobileOnlyBack
      right={right}
    />
  );
}

function RevokedJob({ job }: { job: VendorJob }) {
  const cancelled = job.status === 'cancelled';
  return (
    <div>
      <JobHeader job={job} />
      <Hero tone="neutral" icon={Prohibit} eyebrow="Closed" title={cancelled ? 'Job cancelled' : 'No longer assigned to you'} live>
        {job.closedReason ?? 'This job is closed.'} You don't need to do anything. Job instructions and photos are no longer available to you.
      </Hero>
      <dl className="mt-5 space-y-3 px-1">
        <div>
          <dt className="text-label text-muted-foreground">Job</dt>
          <dd className="tabular font-medium">{job.ref}</dd>
        </div>
        <div>
          <dt className="text-label text-muted-foreground">Office</dt>
          <dd className="font-medium">{job.officeLabel}</dd>
        </div>
      </dl>
      <Button asChild variant="secondary" className="mt-5">
        <Link to="/work">Back to My work</Link>
      </Button>
    </div>
  );
}

function VersionThumbs({ version, flagged = [], className }: { version: EvidenceSubmission; flagged?: number[]; className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-2.5', className)} aria-label={`Photos in version ${version.version}`}>
      {version.files.map((f, idx) => {
        const n = idx + 1;
        const bad = flagged.includes(n);
        return (
          <li key={f.id} className="w-[78px]">
            <PhotoThumb file={{ ...f, label: `Page ${n}` }} blurry={bad} className={cn('h-[104px] w-[78px]', bad && 'ring-2 ring-warning ring-offset-2')} />
            {flagged.length > 0 && (
              <p className={cn('mt-1.5 flex items-center gap-1 text-[13px] font-semibold', bad ? 'text-warning' : 'text-success')}>
                {bad ? <WarningCircle size={14} weight="fill" aria-hidden /> : <CheckCircle size={14} weight="fill" aria-hidden />}
                {bad ? 'Retake' : 'Kept'}
              </p>
            )}
          </li>
        );
      })}
    </ul>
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
  const fmt = (iso: string) => formatDayTime(iso, clock);
  const next = nextAction(job);
  const blocker = hasOpenBlocker(job);
  const replied = job.issues.find((i) => i.status === 'response_received');
  const nextConfirm = job.status === 'in_progress' ? job.steps.find((s) => s.kind === 'confirm' && !s.doneAt) : undefined;
  const latest = job.evidenceVersions.at(-1);
  const approved = [...job.evidenceVersions].reverse().find((v) => v.review?.decision === 'approved');
  const completed = job.status === 'completed';
  const canRelease = !['handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status);
  const stages = journey(job);
  const stageNo = stages.findIndex((s) => s.state === 'current') + 1;
  const needsHandover = packet.requiresPhysicalHandover;
  const officeFirst = job.status === 'confirmed' || job.status === 'ready_to_start' || (job.status === 'in_progress' && !!nextConfirm);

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

  // ---- State-specific hero: what happened, what to do now, what happens next ----
  function renderHero() {
    switch (job!.status) {
      case 'confirmed':
      case 'ready_to_start':
        return (
          <Hero
            tone="action"
            icon={Play}
            titleId="hero-h"
            eyebrow="Job confirmed for you"
            title="Start work when you're ready"
            actions={
              <Button size="lg" className="w-full sm:w-auto" onClick={() => setStartOpen(true)}>
                Start work
              </Button>
            }
          >
            <p>
              <DueText iso={job!.dueISO} clock={clock} />. Read the office details below, then tap Start work so Arth knows you have begun.
            </p>
          </Hero>
        );
      case 'in_progress':
        if (nextConfirm) {
          const visit = nextConfirm.id === 'visit_office';
          return (
            <Hero
              tone="action"
              icon={PersonSimpleWalk}
              titleId="hero-h"
              eyebrow={`Step ${stageNo} of ${stages.length}`}
              title={visit ? 'Visit the office' : 'Collect the document'}
              aside={
                <div className="rounded-[14px] bg-background/80 p-3.5 text-body">
                  {visit ? (
                    <>
                      <p className="font-semibold">{packet.officeName}</p>
                      <p className="text-muted-foreground">{packet.counter}</p>
                      <p className="text-muted-foreground">{packet.officeHours}</p>
                    </>
                  ) : (
                    <>
                      <p className="text-label text-muted-foreground">Ask for</p>
                      <p className="font-semibold">{packet.whatToCollect}</p>
                    </>
                  )}
                </div>
              }
              actions={
                <>
                  <CommandErrorNotice state={step.state} onRetry={() => lastStep.current && doStep(lastStep.current)} className="w-full" />
                  <Button size="lg" className="w-full sm:w-auto" onClick={() => doStep(nextConfirm.id)} loading={step.pending}>
                    {visit ? 'I visited the office' : 'I collected the document'}
                  </Button>
                </>
              }
            >
              <p>
                {visit ? 'Go to the counter below. Tap the button when you are there.' : 'Get the certified copy at the counter, then mark it as collected.'}{' '}
                <DueText iso={job!.dueISO} clock={clock} />.
              </p>
            </Hero>
          );
        }
        return (
          <Hero
            tone="action"
            icon={Camera}
            titleId="hero-h"
            eyebrow={`Step ${stageNo} of ${stages.length}`}
            title="Add photos of the document"
            actions={
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={`/work/${job!.id}/evidence`}>
                  Add photos <ArrowRight size={18} aria-hidden />
                </Link>
              </Button>
            }
          >
            <p>
              One clear photo per page ({packet.expectedPages} {packet.expectedPages === 1 ? 'page' : 'pages'}). Arth checks them before {needsHandover ? 'you hand over the originals' : 'closing the job'}.
            </p>
          </Hero>
        );
      case 'changes_requested': {
        const pages = flaggedPages(job!);
        const which = pagesLabel(pages, latest?.files.length ?? pages.length);
        const partial = latest && pages.length < latest.files.length;
        return (
          <Hero
            tone="rework"
            icon={Camera}
            titleId="hero-h"
            eyebrow={`Changes requested on version ${latest?.version}`}
            title={`Retake ${which}`}
            live
            aside={
              latest && (
                <div className="rounded-[14px] bg-background/80 p-3.5">
                  <p className="text-[17px] font-medium leading-snug">“{latest.review?.reason}”</p>
                  <p className="mt-1 text-label text-muted-foreground">
                    {latest.review?.reviewer} · {latest.review && fmt(latest.review.reviewedAt)}
                  </p>
                  <VersionThumbs version={latest} flagged={pages} className="mt-3" />
                </div>
              )
            }
            actions={
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={`/work/${job!.id}/evidence`}>
                  Retake {which} <ArrowRight size={18} aria-hidden />
                </Link>
              </Button>
            }
          >
            <p>{partial ? `Your other pages are kept. You only need to replace ${which}.` : 'Please take new photos of every page.'} Your earlier steps stay done.</p>
          </Hero>
        );
      }
      case 'evidence_submitted':
      case 'under_ops_review':
        return (
          <Hero
            tone="waiting"
            icon={HourglassMedium}
            titleId="hero-h"
            eyebrow="No action needed"
            title="Submitted to Arth"
            live
            aside={latest && <VersionThumbs version={latest} />}
          >
            <p>
              Sent {latest && fmt(latest.submittedAt)} · version {latest?.version} · {latest?.files.length} {latest?.files.length === 1 ? 'photo' : 'photos'}
            </p>
            <p className="mt-2 text-muted-foreground">
              Arth is checking your photos. If they are fine, {needsHandover ? 'you will hand over the originals next' : 'Arth closes the job'}. If something needs fixing, you will see exactly what here.
            </p>
          </Hero>
        );
      case 'qc_approved':
      case 'physical_handover_pending':
        return (
          <Hero
            tone="action"
            icon={Package}
            titleId="hero-h"
            eyebrow={job!.status === 'qc_approved' ? 'Photos approved by Arth' : 'Originals packed'}
            title={job!.status === 'qc_approved' ? 'Hand over the original documents' : 'Report how you sent the originals'}
            actions={
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={`/work/${job!.id}/handover`}>
                  {next.cta?.label ?? 'Hand over documents'} <ArrowRight size={18} aria-hidden />
                </Link>
              </Button>
            }
          >
            <p>{next.explanation}</p>
          </Hero>
        );
      case 'handed_to_arth':
        return (
          <Hero tone="waiting" icon={Truck} titleId="hero-h" eyebrow="No action needed" title="Waiting for Arth to confirm" live>
            <p>
              You reported the handover {job!.handover?.reportedAt && fmt(job!.handover.reportedAt)}
              {job!.handover?.method === 'courier' ? ` (courier ${job!.handover.courierRef ?? ''})` : job!.handover?.method === 'dropoff' ? ' (dropped at Arth office)' : ''}.
            </p>
            <p className="mt-2 text-muted-foreground">The job finishes after Arth confirms it received the documents.</p>
          </Hero>
        );
      case 'awaiting_arth_closeout':
        return (
          <Hero tone="waiting" icon={HourglassMedium} titleId="hero-h" eyebrow="No action needed" title={needsHandover ? 'Arth received the documents' : 'Arth approved your proof'} live>
            <p className="text-muted-foreground">Arth is doing final checks. You will see "Work completed" when it is closed.</p>
          </Hero>
        );
      case 'completed':
        return (
          <Hero
            tone="success"
            icon={SealCheck}
            titleId="hero-h"
            eyebrow="Read-only record"
            title="Work completed"
            aside={
              <div className="rounded-[14px] bg-background/80 p-4">
                <InfoList
                  items={[
                    { label: 'Closed', value: job!.completedAt ? fmt(job!.completedAt) : '—' },
                    { label: 'Photos', value: approved ? `Approved, version ${approved.version} (${approved.review && fmt(approved.review.reviewedAt)})` : 'Approved' },
                    {
                      label: 'Original documents',
                      value: !needsHandover
                        ? 'No handover needed'
                        : job!.handover?.receivedAt
                          ? `Received by Arth ${fmt(job!.handover.receivedAt)}${job!.handover.method === 'courier' ? ', sent by courier' : job!.handover.method === 'dropoff' ? ', dropped off' : ''}`
                          : 'Handed over',
                    },
                    { label: 'Agreed payout', value: <span className="tabular">{formatINR(job!.agreedPayoutINR)}</span> },
                  ]}
                />
              </div>
            }
          >
            <p>Nothing else to do. Thank you.</p>
          </Hero>
        );
      default:
        return null;
    }
  }

  return (
    <div>
      <JobHeader
        job={job}
        right={
          !completed && (
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 text-muted-foreground"
              aria-label="Need help? Open Help and problems"
              onClick={() => {
                const d = document.getElementById('help') as HTMLDetailsElement | null;
                if (!d) return;
                d.open = true;
                d.scrollIntoView({ behavior: 'smooth', block: 'start' });
                d.querySelector('summary')?.focus({ preventScroll: true });
              }}
            >
              <Lifebuoy size={18} aria-hidden /> Help
            </Button>
          )
        }
      />

      {renderHero()}

      {replied && (
        <Notice
          tone="warning"
          icon={ChatCircleText}
          title="Arth replied to your problem report"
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
          You still own this job. Arth decides the next step and will reply here. Your due date only changes if Arth tells you.
        </Notice>
      )}

      {!completed && (
        <section aria-labelledby="progress-h" className="mt-7 px-1">
          <h2 id="progress-h" className="mb-3 text-[15px] font-semibold">
            Your progress
          </h2>
          <StageList stages={stages} format={fmt} />
        </section>
      )}

      <h2 className="mb-2 mt-8 px-1 text-[15px] font-semibold">{completed ? 'Job record' : 'Job details'}</h2>
      <DisclosureGroup>
        <Disclosure icon={Buildings} title="Office details" meta={packet.officeName} defaultOpen={officeFirst}>
          <InfoList
            items={[
              { label: 'Office', value: packet.officeName },
              { label: 'Address', value: packet.officeAddressLine },
              { label: 'Where to go', value: packet.counter },
              { label: 'Office hours', value: packet.officeHours },
            ]}
          />
        </Disclosure>

        <Disclosure icon={FileText} title="What to collect and references" meta={packet.whatToCollect}>
          <ol className="list-decimal space-y-1.5 pl-5 text-body">
            {packet.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <dl className="mt-4 space-y-2 rounded-[12px] bg-surface p-3.5">
            {packet.permittedReferences.map((r) => (
              <div key={r.label} className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-label text-muted-foreground">{r.label}</dt>
                <dd className="tabular font-semibold">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-label text-muted-foreground">{packet.usageNote}</p>
        </Disclosure>

        {job.evidenceVersions.length > 0 && (
          <Disclosure
            icon={Images}
            title="Photos sent to Arth"
            meta={`${job.evidenceVersions.length} ${job.evidenceVersions.length === 1 ? 'version' : 'versions'} · latest ${
              latest?.review ? (latest.review.decision === 'approved' ? 'approved' : 'changes requested') : 'waiting for review'
            }`}
          >
            <ul className="space-y-5">
              {[...job.evidenceVersions].reverse().map((v) => (
                <li key={v.version}>
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-label">
                    <span className="font-semibold">Version {v.version}</span>
                    <span className="text-muted-foreground">sent {fmt(v.submittedAt)}</span>
                    {v.review ? (
                      <Badge tone={v.review.decision === 'approved' ? 'success' : 'warning'}>{v.review.decision === 'approved' ? 'Approved' : 'Changes requested'}</Badge>
                    ) : (
                      <Badge>Waiting for review</Badge>
                    )}
                  </div>
                  <VersionThumbs version={v} flagged={v.review?.decision === 'rejected_with_reason' && v === latest ? flaggedPages(job) : []} />
                  {v.review?.reason && <p className="mt-2 text-body">“{v.review.reason}”</p>}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}

        <Disclosure icon={Wallet} title="Payment and approved costs" meta={`Agreed payout ${formatINR(job.agreedPayoutINR)}`}>
          <p className="tabular text-[22px] font-semibold">{formatINR(job.agreedPayoutINR)}</p>
          <p className="text-label text-muted-foreground">The agreed amount for this job. This is not a payment record.</p>
          <p className="mt-3 text-body">{packet.approvedExpenses}</p>
          {job.issues
            .filter((i) => i.fee)
            .map((i) => (
              <p key={i.id} className="mt-3 flex flex-wrap items-center gap-2 text-body">
                Extra fee request <span className="tabular font-semibold">{formatINR(i.fee!.amountINR)}</span>
                <Badge tone={i.fee!.decision === 'approved' ? 'success' : i.fee!.decision === 'declined' ? 'danger' : 'warning'}>
                  {i.fee!.decision === 'pending' ? 'Needs Arth approval' : i.fee!.decision === 'approved' ? 'Approved by Arth' : 'Not approved'}
                </Badge>
              </p>
            ))}
        </Disclosure>

        {completed && (
          <Disclosure icon={ListChecks} title="All steps" meta={`${stages.filter((s) => s.state === 'done').length} steps done`}>
            <StageList stages={stages} format={fmt} collapsible={false} />
          </Disclosure>
        )}

        <Disclosure icon={ClockCounterClockwise} title="Activity" meta={`${job.eventLog.length} updates, newest first`}>
          <Timeline events={job.eventLog} clock={clock} />
        </Disclosure>

        <Disclosure
          id="help"
          icon={Lifebuoy}
          title={completed ? 'Help' : 'Help and problems'}
          meta={job.issues.length ? `${job.issues.length} reported` : completed ? 'Questions about this job' : 'Office closed, document missing, extra fee'}
          defaultOpen={!!blocker || !!replied}
        >
          {completed ? (
            <p className="text-body text-muted-foreground">This job is finished. For questions, use Help in Account.</p>
          ) : (
            <>
              <p className="text-body text-muted-foreground">Tell Arth here. You don't need to call.</p>
              <Button asChild variant="secondary" className="mt-3 w-full sm:w-auto">
                <Link to={`/work/${job.id}/issue/new`}>Report a problem</Link>
              </Button>
            </>
          )}
          {job.issues.length > 0 && (
            <ul className="mt-4 divide-y divide-border border-t border-border">
              {job.issues.map((i) => (
                <li key={i.id}>
                  <Link to={`/work/${job.id}/issues/${i.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:text-primary">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{ISSUE_LABELS[i.code]}</span>
                      <span className="text-label text-muted-foreground">
                        {i.ref} · {fmt(i.createdAt)}
                      </span>
                    </span>
                    <Badge tone={ISSUE_STATUS_LABEL[i.status].tone}>{ISSUE_STATUS_LABEL[i.status].label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {canRelease && (
            <div className="mt-5 border-t border-border pt-3">
              <Button variant="link" className="text-destructive" onClick={() => setReleaseOpen(true)}>
                I can't continue with this job
              </Button>
            </div>
          )}
        </Disclosure>
      </DisclosureGroup>

      <Sheet open={startOpen} onOpenChange={setStartOpen}>
        <SheetContent title="Start work?" description="Arth will see that you have started this job.">
          <ul className="space-y-3 text-body">
            <li className="flex gap-2">
              <ListChecks size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                Finish by <strong>{fmt(job.dueISO)}</strong>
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
        <SheetContent title="Can't continue with this job?" description="Arth will give this job to someone else. You will lose access to the job details. This can't be undone.">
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
