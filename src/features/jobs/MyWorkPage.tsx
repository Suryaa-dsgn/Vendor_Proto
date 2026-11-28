import * as React from 'react';
import { Link, Outlet, useParams } from 'react-router-dom';
import { Briefcase, CaretDown, WarningCircle } from '@phosphor-icons/react';
import { useStore, useWorld } from '@/app/store-context';
import { groupJobs, nextAction, selectVendorProfile } from '@/domain/selectors';
import type { VendorJob } from '@/domain/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { EmptyState, SectionHeading } from '@/components/patterns';
import { DetailPlaceholder, PageTitle, SplitView } from '../shared/SplitView';
import { JobCard } from './parts';

let firstLoadDone = false;

/** Brief skeleton on first app load, to model fetching assigned work. */
function useInitialLoad() {
  const store = useStore();
  const [loading, setLoading] = React.useState(!firstLoadDone && store.latencyMs > 0);
  React.useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => {
      firstLoadDone = true;
      setLoading(false);
    }, Math.min(store.latencyMs, 500));
    return () => clearTimeout(t);
  }, [loading, store.latencyMs]);
  return loading;
}

function greeting(clock: string) {
  const h = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(new Date(clock)));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const PRIORITY_COPY: Partial<Record<VendorJob['status'], string>> = {
  changes_requested: 'Upload clearer document photo',
  confirmed: 'New job confirmed: start when ready',
  ready_to_start: 'Start your confirmed job',
  qc_approved: 'Hand over the original documents',
  physical_handover_pending: 'Report how you sent the originals',
};

function PriorityCard({ job }: { job: VendorJob }) {
  const next = nextAction(job);
  const replied = job.issues.find((i) => i.status === 'response_received');
  const title = replied ? 'Arth replied to your problem report' : (PRIORITY_COPY[job.status] ?? next.title);
  const to = replied ? `/work/${job.id}/issues/${replied.id}` : next.cta && 'to' in next.cta ? next.cta.to : `/work/${job.id}`;
  const label = replied ? 'Read reply' : job.status === 'changes_requested' ? 'Fix now' : next.cta?.label ?? 'Open job';
  return (
    <section aria-label="Action needed" className="mb-7 rounded-card bg-foreground p-5 text-background shadow-raised">
      <p className="flex items-center gap-2 text-label font-semibold uppercase tracking-wide text-background/70">
        <WarningCircle size={18} weight="fill" className="text-[#f5c26b]" aria-hidden /> Action needed
      </p>
      <p className="mt-2 text-[19px] font-semibold leading-snug tracking-[-0.01em]">{title}</p>
      <p className="mt-1 text-body text-background/75">
        {job.ref} · {job.serviceLabel}
      </p>
      {job.status === 'changes_requested' && !replied && <p className="mt-2 text-body text-background/90">“{next.explanation}”</p>}
      <Button asChild size="lg" className="mt-4 w-full bg-background text-foreground hover:bg-background/90 sm:w-auto">
        <Link to={to}>{label}</Link>
      </Button>
    </section>
  );
}

function Group({ title, jobs, clock, activeId, limit }: { title: string; jobs: VendorJob[]; clock: string; activeId?: string; limit?: number }) {
  const [all, setAll] = React.useState(false);
  if (jobs.length === 0) return null;
  const shown = limit && !all ? jobs.slice(0, limit) : jobs;
  const id = `grp-${title.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <section className="mb-8" aria-labelledby={id}>
      <SectionHeading id={id} count={jobs.length}>
        {title}
      </SectionHeading>
      <ul className="space-y-3">
        {shown.map((j) => (
          <JobCard key={j.id} job={j} clock={clock} active={j.id === activeId} />
        ))}
      </ul>
      {limit && jobs.length > limit && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} className="mt-2 flex h-11 items-center gap-1.5 text-[15px] font-semibold text-primary">
          {all ? 'Show less' : `View all (${jobs.length})`}
          <CaretDown size={16} className={cn(all && 'rotate-180')} aria-hidden />
        </button>
      )}
    </section>
  );
}

export function MyWorkList() {
  const { jobId } = useParams();
  const loading = useInitialLoad();
  const clock = useWorld((w) => w.clock);
  const name = useWorld((w) => selectVendorProfile(w, w.activeVendorId)?.name ?? '');
  const g = useWorld((w) => groupJobs(w, w.activeVendorId));
  const toWorkOn = g.attention.length + g.progress.length;
  const total = toWorkOn + g.waiting.length + g.finished.length;

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading your work">
        <Skeleton className="mb-2 h-8 w-56" />
        <Skeleton className="mb-6 h-5 w-40" />
        <Skeleton className="mb-6 h-40 w-full rounded-card" />
        <Skeleton className="mb-3 h-36 w-full rounded-card" />
        <Skeleton className="h-36 w-full rounded-card" />
      </div>
    );
  }

  return (
    <div>
      <PageTitle
        title={`${greeting(clock)}, ${name}`}
        subtitle={
          toWorkOn > 0
            ? `You have ${toWorkOn} ${toWorkOn === 1 ? 'job' : 'jobs'} to work on`
            : g.waiting.length > 0
              ? 'Nothing to do right now. Arth is working on your submitted jobs.'
              : 'No active jobs right now.'
        }
      />
      {g.attention[0] && <PriorityCard job={g.attention[0]} />}

      {total === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No assigned work yet"
          body="New opportunities will appear under Offers. Jobs show here only after Arth confirms them for you."
          action={
            <Button asChild>
              <Link to="/offers">View offers</Link>
            </Button>
          }
        />
      ) : (
        <>
          <Group title="Needs attention" jobs={g.attention} clock={clock} activeId={jobId} />
          <Group title="In progress" jobs={g.progress} clock={clock} activeId={jobId} />
          <Group title="Waiting for Arth" jobs={g.waiting} clock={clock} activeId={jobId} />
          <Group title="Finished" jobs={g.finished} clock={clock} activeId={jobId} limit={2} />
        </>
      )}
    </div>
  );
}

export function WorkLayout() {
  const { jobId } = useParams();
  return <SplitView list={<MyWorkList />} detail={<Outlet />} hasDetail={!!jobId} />;
}

export function WorkIndexPanel() {
  return <DetailPlaceholder icon={<Briefcase size={32} weight="duotone" />} title="Select a job" body="Open a job to see what to do next, the office details and your steps." />;
}
