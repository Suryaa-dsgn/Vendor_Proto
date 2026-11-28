import type { JobEvent } from '@/domain/types';
import { formatDay, formatDayTime, formatTime, minutesUntil } from '@/lib/format';
import { cn } from '@/lib/utils';

/** "Due Today, 6:00 PM". Turns warm when less than 3 hours remain, and says "soon", so urgency is not shown by colour alone. */
export function DueText({ iso, clock, short }: { iso: string; clock: string; short?: boolean }) {
  const left = minutesUntil(iso, clock);
  const overdue = left < 0;
  const soon = !overdue && left <= 180;
  return (
    <span className={cn('tabular', (soon || overdue) && 'font-semibold text-warning')}>
      {overdue ? 'Overdue, was due ' : 'Due '}
      {formatDayTime(iso, clock)}
      {soon && !short && ' (soon)'}
    </span>
  );
}

export function Timeline({ events, clock }: { events: JobEvent[]; clock: string }) {
  if (events.length === 0) return <p className="text-body text-muted-foreground">No updates yet.</p>;
  return (
    <ul className="space-y-3">
      {[...events].reverse().map((e) => (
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
