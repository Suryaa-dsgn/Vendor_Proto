import { Link } from 'react-router-dom';
import { CalendarBlank, CaretRight, Check, Circle, MapPin } from '@phosphor-icons/react';
import { nextAction } from '@/domain/selectors';
import type { JobEvent, VendorJob, WorkStep } from '@/domain/types';
import { formatDay, formatDayTime, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { JobStatusBadge, SampleTag } from '@/components/patterns';

export function JobCard({ job, clock, active }: { job: VendorJob; clock: string; active?: boolean }) {
  const next = nextAction(job);
  const finished = ['completed', 'cancelled', 'reassigned'].includes(job.status);
  return (
    <li>
      <Link
        to={`/work/${job.id}`}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group block rounded-card border bg-background p-4 shadow-card transition-[border-color] hover:border-[var(--border-strong)] sm:p-5',
          active ? 'border-primary ring-1 ring-primary' : 'border-border',
        )}
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <JobStatusBadge status={job.status} />
          <span className="text-label text-muted-foreground">{job.ref}</span>
        </div>
        <h3 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">{job.serviceLabel}</h3>
        <p className="mt-1 flex items-start gap-1.5 text-body text-muted-foreground">
          <MapPin size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{job.officeLabel}</span>
        </p>
        {!finished && (
          <p className="mt-1 flex items-center gap-1.5 text-body text-muted-foreground">
            <CalendarBlank size={18} className="shrink-0" aria-hidden />
            Due {formatDayTime(job.dueISO, clock)} <SampleTag />
          </p>
        )}
        <div className="mt-3 flex items-center gap-2 rounded-[10px] bg-surface px-3.5 py-2.5 group-hover:bg-primary-soft">
          <span className="min-w-0 flex-1 text-[15px]">
            <span className="text-muted-foreground">{finished ? '' : 'Next: '}</span>
            <span className="font-semibold">{next.title}</span>
          </span>
          <CaretRight size={18} className="shrink-0 text-primary" aria-hidden />
        </div>
      </Link>
    </li>
  );
}

export function Checklist({ steps, clock }: { steps: WorkStep[]; clock: string }) {
  const firstOpen = steps.findIndex((s) => !s.doneAt);
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const done = !!s.doneAt;
        const current = i === firstOpen;
        return (
          <li key={s.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && (
              <span aria-hidden className={cn('absolute left-[13px] top-7 h-[calc(100%-20px)] w-0.5', done ? 'bg-success' : 'bg-border')} />
            )}
            <span
              aria-hidden
              className={cn(
                'relative z-10 mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                done && 'border-success bg-success text-white',
                current && 'border-primary bg-primary-soft text-primary',
                !done && !current && 'border-border bg-background text-muted-foreground',
              )}
            >
              {done ? <Check size={14} weight="bold" /> : current ? <Circle size={10} weight="fill" /> : <span className="text-[12px] font-semibold">{i + 1}</span>}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn('font-semibold leading-snug', !done && !current && 'text-muted-foreground')}>
                {s.label}
                <span className="sr-only">{done ? ', done' : current ? ', current step' : ', not started'}</span>
              </p>
              <p className="text-label text-muted-foreground">{done ? `Done ${formatDayTime(s.doneAt!, clock)}` : s.hint}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Timeline({ events, clock }: { events: JobEvent[]; clock: string }) {
  if (events.length === 0) return <p className="text-body text-muted-foreground">No updates yet.</p>;
  return (
    <ul className="space-y-3">
      {events.map((e) => (
        <li key={e.id} className="flex gap-3 text-body">
          <span className="tabular w-[92px] shrink-0 text-label text-muted-foreground">
            {formatDay(e.at, clock)}
            <br />
            {formatTime(e.at)}
          </span>
          <span className="min-w-0 flex-1">{e.text}</span>
        </li>
      ))}
    </ul>
  );
}
