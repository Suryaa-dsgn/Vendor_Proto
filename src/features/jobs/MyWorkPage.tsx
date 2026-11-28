import * as React from 'react';
import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Camera,
  ChatCircleText,
  CheckCircle,
  ClockCounterClockwise,
  HourglassMedium,
  Package,
  PersonSimpleWalk,
  Play,
  Prohibit,
  type Icon,
} from '@phosphor-icons/react';
import { useStore, useWorld } from '@/app/store-context';
import { flaggedPages, groupJobs, nextAction, pagesLabel, selectVendorProfile, waitingSummary } from '@/domain/selectors';
import { ISSUE_LABELS } from '@/domain/vendorService';
import type { VendorJob } from '@/domain/types';
import { formatDay, formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { EmptyState, PhotoThumb } from '@/components/patterns';
import { Eyebrow, Hero, Row, RowIcon, RowList, Segmented, type HeroTone } from '@/components/layout';
import { DetailPlaceholder, PageTitle, SplitView } from '../shared/SplitView';
import { DueText } from './parts';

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

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What the vendor must do for this job, phrased action-first, plus where the button goes. */
export function taskFor(job: VendorJob): { icon: Icon; tone: HeroTone; eyebrow: string; title: string; cta: string; to: string } {
  const base = `/work/${job.id}`;
  const replied = job.issues.find((i) => i.status === 'response_received');
  if (replied) {
    return { icon: ChatCircleText, tone: 'action', eyebrow: 'Arth replied', title: `Read Arth's reply: ${ISSUE_LABELS[replied.code].toLowerCase()}`, cta: 'Read reply', to: `${base}/issues/${replied.id}` };
  }
  switch (job.status) {
    case 'changes_requested': {
      const pages = flaggedPages(job);
      const which = pagesLabel(pages, job.evidenceVersions.at(-1)?.files.length ?? pages.length);
      return { icon: Camera, tone: 'rework', eyebrow: 'Changes requested', title: `Retake ${which}`, cta: `Retake ${which}`, to: `${base}/evidence` };
    }
    case 'confirmed':
    case 'ready_to_start':
      return { icon: Play, tone: 'action', eyebrow: 'New job confirmed', title: 'Start work when you are ready', cta: 'View job and start', to: base };
    case 'qc_approved':
      return { icon: Package, tone: 'action', eyebrow: 'Photos approved', title: 'Hand over the original documents', cta: 'Hand over documents', to: `${base}/handover` };
    case 'physical_handover_pending':
      return { icon: Package, tone: 'action', eyebrow: 'Originals packed', title: 'Report how you sent the originals', cta: 'Report handover', to: `${base}/handover` };
    default: {
      const next = nextAction(job);
      const photos = next.cta && 'to' in next.cta;
      return {
        icon: photos ? Camera : PersonSimpleWalk,
        tone: 'action',
        eyebrow: 'In progress',
        title: next.title,
        cta: photos ? 'Add photos' : 'Continue',
        to: photos ? `${base}/evidence` : base,
      };
    }
  }
}

function PriorityHero({ job, clock }: { job: VendorJob; clock: string }) {
  const t = taskFor(job);
  const latest = job.evidenceVersions.at(-1);
  const rework = job.status === 'changes_requested' && !job.issues.some((i) => i.status === 'response_received');
  const pages = rework ? flaggedPages(job) : [];
  return (
    <Hero
      tone={t.tone}
      icon={t.icon}
      label="Your next task"
      eyebrow={
        <>
          {t.eyebrow} · <span className="tabular">{job.ref}</span>
        </>
      }
      title={cap(t.title)}
      aside={
        rework && latest ? (
          <div className="flex items-center gap-3 rounded-[14px] bg-background/70 p-2.5">
            <div className="flex shrink-0 gap-1.5">
              {latest.files
                .map((f, i) => ({ f, n: i + 1 }))
                .filter(({ n }) => pages.includes(n))
                .slice(0, 2)
                .map(({ f }) => (
                  <PhotoThumb key={f.id} file={{ ...f, label: undefined }} blurry className="h-[68px] w-[52px]" />
                ))}
            </div>
            <p className="min-w-0 text-body">“{latest.review?.reason}”</p>
          </div>
        ) : undefined
      }
      actions={
        <Button asChild size="lg" className="w-full sm:w-auto">
          <Link to={t.to}>
            {t.cta} <ArrowRight size={18} aria-hidden />
          </Link>
        </Button>
      }
    >
      <p className="font-medium">{job.serviceLabel}</p>
      <p className="text-muted-foreground">{job.officeLabel}</p>
      <p className="mt-1">
        <DueText iso={job.dueISO} clock={clock} />
      </p>
    </Hero>
  );
}

function rowIcon(job: VendorJob): { icon: Icon; tone: 'primary' | 'warning' | 'neutral' | 'success' } {
  const t = taskFor(job);
  return { icon: t.icon, tone: t.tone === 'rework' ? 'warning' : 'primary' };
}

function ActiveView({ jobs, waiting, clock, activeId, search, historyCount }: { jobs: VendorJob[]; waiting: VendorJob[]; clock: string; activeId?: string; search: string; historyCount: number }) {
  const [first, ...rest] = jobs;

  if (!first && waiting.length === 0) {
    return historyCount > 0 ? (
      <EmptyState
        icon={Briefcase}
        title="No active jobs"
        body="New opportunities appear under Offers. Your finished jobs are in History."
        action={
          <Button asChild>
            <Link to="/offers">View offers</Link>
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={Briefcase}
        title="No assigned work yet"
        body="New opportunities appear under Offers. Jobs show here only after Arth confirms them for you."
        action={
          <Button asChild>
            <Link to="/offers">View offers</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-7">
      {first ? (
        <>
          {/* On desktop the selected job's hero is already in the detail pane: show a compact selected row instead of a second hero. */}
          <div className={cn(first.id === activeId && 'lg:hidden')}>
            <PriorityHero job={first} clock={clock} />
          </div>
          {first.id === activeId && (
            <section aria-label="Your next task" className="hidden lg:block">
              <Eyebrow>Your next task</Eyebrow>
              <RowList>
                <Row
                  to={`/work/${first.id}${search}`}
                  active
                  leading={<RowIcon icon={rowIcon(first).icon} tone={rowIcon(first).tone} />}
                  title={cap(taskFor(first).title)}
                  meta={
                    <>
                      <span className="tabular">{first.ref}</span> · {first.serviceLabel} · <DueText iso={first.dueISO} clock={clock} short />
                    </>
                  }
                />
              </RowList>
            </section>
          )}
        </>
      ) : (
        <Hero tone="waiting" icon={HourglassMedium} label="Your next task" title="Nothing to do right now" live>
          Arth is working on the jobs you sent. We'll tell you here when you need to do something.
        </Hero>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="todo-h">
          <Eyebrow id="todo-h" count={rest.length}>
            Also to do
          </Eyebrow>
          <RowList label="Other jobs to work on">
            {rest.map((j) => {
              const t = taskFor(j);
              const ic = rowIcon(j);
              return (
                <Row
                  key={j.id}
                  to={`/work/${j.id}${search}`}
                  active={j.id === activeId}
                  leading={<RowIcon icon={ic.icon} tone={ic.tone} />}
                  title={cap(t.title)}
                  meta={
                    <>
                      <span className="tabular">{j.ref}</span> · {j.serviceLabel} · <DueText iso={j.dueISO} clock={clock} short />
                    </>
                  }
                />
              );
            })}
          </RowList>
        </section>
      )}

      {waiting.length > 0 && (
        <section aria-labelledby="waiting-h">
          <Eyebrow id="waiting-h" count={waiting.length}>
            Waiting for Arth
          </Eyebrow>
          <p className="-mt-1 mb-2 text-label text-muted-foreground">Nothing for you to do. We'll tell you when Arth decides.</p>
          <RowList quiet label="Jobs waiting for Arth">
            {waiting.map((j) => {
              const w = waitingSummary(j);
              return (
                <Row
                  key={j.id}
                  to={`/work/${j.id}${search}`}
                  active={j.id === activeId}
                  muted
                  leading={<RowIcon icon={HourglassMedium} />}
                  title={w.title}
                  meta={
                    <>
                      <span className="tabular">{j.ref}</span> · {j.serviceLabel}
                      {w.since && <> · sent {formatDayTime(w.since, clock)}</>}
                    </>
                  }
                />
              );
            })}
          </RowList>
        </section>
      )}
    </div>
  );
}

function HistoryView({ jobs, clock, activeId, search }: { jobs: VendorJob[]; clock: string; activeId?: string; search: string }) {
  if (jobs.length === 0) {
    return <EmptyState icon={ClockCounterClockwise} title="No finished jobs yet" body="Jobs you complete will be listed here as a record." />;
  }
  return (
    <RowList quiet label="Finished jobs">
      {jobs.map((j) => {
        const done = j.status === 'completed';
        return (
          <Row
            key={j.id}
            to={`/work/${j.id}${search}`}
            active={j.id === activeId}
            muted
            leading={<RowIcon icon={done ? CheckCircle : Prohibit} tone={done ? 'success' : 'neutral'} />}
            title={j.serviceLabel}
            meta={
              <>
                <span className="tabular">{j.ref}</span> · {done ? `Completed ${formatDay(j.completedAt ?? j.confirmedAt, clock)}` : j.status === 'cancelled' ? 'Cancelled' : 'No longer assigned'}
              </>
            }
            trailing={<span className="hidden text-label font-semibold text-primary xs:inline">View record</span>}
          />
        );
      })}
    </RowList>
  );
}

export function MyWorkList() {
  const { jobId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const view = params.get('view') === 'history' ? 'history' : 'active';
  const search = view === 'history' ? '?view=history' : '';
  const loading = useInitialLoad();
  const clock = useWorld((w) => w.clock);
  const name = useWorld((w) => selectVendorProfile(w, w.activeVendorId)?.name ?? '');
  const g = useWorld((w) => groupJobs(w, w.activeVendorId));
  const todo = [...g.attention, ...g.progress];

  if (loading) {
    return (
      <div aria-busy="true" aria-label="Loading your work">
        <Skeleton className="mb-2 h-8 w-56" />
        <Skeleton className="mb-6 h-5 w-40" />
        <Skeleton className="mb-6 h-48 w-full rounded-[20px]" />
        <Skeleton className="h-36 w-full rounded-card" />
      </div>
    );
  }

  const summary =
    todo.length === 0 && g.waiting.length === 0
      ? 'No active jobs right now.'
      : [todo.length ? `${todo.length} ${todo.length === 1 ? 'job needs' : 'jobs need'} you` : 'Nothing needs you now', g.waiting.length ? `${g.waiting.length} waiting for Arth` : null]
          .filter(Boolean)
          .join(' · ');

  return (
    <div>
      <PageTitle title={`${greeting(clock)}, ${name}`} subtitle={<span className="font-medium text-foreground/80">{summary}</span>} />
      <div className="mb-5">
        <Segmented
          label="Show"
          items={[
            { to: location.pathname, label: 'Active', active: view === 'active' },
            { to: `${location.pathname}?view=history`, label: 'History', count: g.finished.length, active: view === 'history' },
          ]}
        />
      </div>
      {view === 'active' ? (
        <ActiveView jobs={todo} waiting={g.waiting} clock={clock} activeId={jobId} search={search} historyCount={g.finished.length} />
      ) : (
        <HistoryView jobs={g.finished} clock={clock} activeId={jobId} search={search} />
      )}
    </div>
  );
}

export function WorkLayout() {
  const { jobId } = useParams();
  return <SplitView list={<MyWorkList />} detail={<Outlet />} hasDetail={!!jobId} />;
}

export function WorkIndexPanel() {
  return (
    <DetailPlaceholder
      icon={<Briefcase size={32} weight="duotone" />}
      title="Select a job"
      body="Your next task is on the left. Open any job to see what to do, the office details and your progress."
    />
  );
}
