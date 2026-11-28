import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CalendarCheck,
  CheckCircle,
  ClockCountdown,
  Hourglass,
  Info,
  ListChecks,
  LockSimple,
  MapPin,
  Prohibit,
  UserSwitch,
  XCircle,
} from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { selectOffer } from '@/domain/selectors';
import type { DeclineReason } from '@/domain/types';
import { formatDayTime, formatDuration, minutesUntil } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CommandErrorNotice, DetailHeader, EmptyState, KeyValue, Money, Notice, SampleTag } from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { effectiveOfferStatus } from './OffersPage';

const DECLINE_REASONS: { id: DeclineReason; label: string }[] = [
  { id: 'busy', label: 'Busy' },
  { id: 'too_far', label: 'Too far' },
  { id: 'cant_finish_on_time', label: "Can't finish on time" },
  { id: 'other', label: 'Other' },
];

export function OfferDetailPage() {
  const { offerId = '' } = useParams();
  const api = useApi();
  const offer = useWorld((w) => selectOffer(w, w.activeVendorId, offerId));
  const status = useWorld((w) => (offer ? effectiveOfferStatus(w, offer) : undefined));
  const clock = useWorld((w) => w.clock);
  const respond = useCommand(api.respondToOffer);
  const lastAnswer = React.useRef<{ available: boolean; reason?: DeclineReason } | null>(null);
  const [declineOpen, setDeclineOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [reason, setReason] = React.useState<DeclineReason>('busy');

  // delivered -> viewed (silent, best effort).
  React.useEffect(() => {
    if (offer?.status === 'delivered') api.viewOffer(offer.id).catch(() => undefined);
  }, [api, offer?.id, offer?.status]);

  React.useEffect(() => {
    respond.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerId]);

  if (!offer || !status) {
    return (
      <div>
        <DetailHeader title="Offer not found" backTo="/offers" backLabel="Back to offers" mobileOnlyBack />
        <EmptyState icon={Info} title="We couldn't find this offer" body="It may not be offered to you, or the link is wrong." action={<Button asChild variant="secondary"><Link to="/offers">See my offers</Link></Button>} />
      </div>
    );
  }

  const open = status === 'delivered' || status === 'viewed';
  const left = minutesUntil(offer.responseDeadlineISO, clock);

  async function answer(available: boolean, r?: DeclineReason) {
    lastAnswer.current = { available, reason: r };
    const res = await respond.run(offer!.id, available, r);
    if (res.ok) {
      setDeclineOpen(false);
      setCancelOpen(false);
      toast.success(available ? 'Response received' : 'Response sent', {
        description: available ? "We'll confirm here if the job is yours." : 'Thanks for letting Arth know.',
      });
    }
  }
  const retry = () => lastAnswer.current && answer(lastAnswer.current.available, lastAnswer.current.reason);

  return (
    <div className="pb-28 lg:pb-0">
      <DetailHeader title={offer.serviceLabel} eyebrow={offer.ref} backTo="/offers" backLabel="Back to offers" mobileOnlyBack />

      <StatusBlock status={status} offerJobId={offer.jobId} respondedAt={offer.respondedAt} reason={offer.declineReason} onCancel={() => setCancelOpen(true)} clock={clock} />

      <Card className="mt-4">
        <p className="flex items-start gap-2 text-[16px] font-medium">
          <MapPin size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 break-words">{offer.officeLabel}</span>
        </p>
        <p className="ml-7 text-body text-muted-foreground">{offer.broadArea}</p>
        <div className="mt-4 border-t border-border pt-4">
          <Money amount={offer.payoutINR} size="lg" label="Your payout" />
          <p className="mt-1 text-label text-muted-foreground">Fixed amount set by Arth. Any approved office fee is handled separately.</p>
        </div>
        <dl className="mt-3 divide-y divide-border border-t border-border">
          <KeyValue label="Finish work by">
            <span className="inline-flex flex-wrap items-center gap-2">
              {formatDayTime(offer.deadlineISO, clock)} <SampleTag />
            </span>
          </KeyValue>
          <KeyValue label="Time needed">{offer.estimatedTurnaround}</KeyValue>
          <KeyValue label="Respond by">
            <span className="inline-flex flex-wrap items-center gap-2">
              {formatDayTime(offer.responseDeadlineISO, clock)}
              {open && <span className="font-normal text-muted-foreground">(about {formatDuration(Math.max(left, 0))} left)</span>}
            </span>
          </KeyValue>
        </dl>
      </Card>

      <Card className="mt-4">
        <h2 className="mb-2 flex items-center gap-2 text-[16px] font-semibold">
          <ListChecks size={20} aria-hidden /> What you'll do
        </h2>
        <p className="text-body">{offer.description}</p>
        {offer.prerequisites.length > 0 && (
          <>
            <h3 className="mb-1.5 mt-4 text-label font-semibold uppercase tracking-wide text-muted-foreground">Before you go</h3>
            <ul className="space-y-1.5">
              {offer.prerequisites.map((p) => (
                <li key={p} className="flex gap-2 text-body">
                  <CheckCircle size={18} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden /> {p}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-4 flex items-start gap-2 rounded-[10px] bg-surface p-3 text-label text-muted-foreground">
          <LockSimple size={18} className="mt-0.5 shrink-0" aria-hidden />
          The exact office counter and document details are shared only after Arth confirms the job for you.
        </p>
      </Card>

      {open && (
        <div className="fixed inset-x-0 bottom-[calc(64px+var(--safe-bottom))] z-20 border-t border-border bg-background/95 px-4 pb-3 pt-3 backdrop-blur lg:static lg:mt-5 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <div className="mx-auto max-w-[640px]">
            <CommandErrorNotice state={respond.state} onRetry={retry} className="mb-3" />
            <div className="flex gap-3">
              <Button variant="secondary" size="lg" className="flex-1" onClick={() => setDeclineOpen(true)} disabled={respond.pending}>
                Not available
              </Button>
              <Button size="lg" className="flex-[1.4]" onClick={() => answer(true)} loading={respond.pending && lastAnswer.current?.available} disabled={respond.pending}>
                I'm available
              </Button>
            </div>
            <p className="mt-2 text-center text-label text-muted-foreground">Being available doesn't guarantee assignment. We'll confirm here.</p>
          </div>
        </div>
      )}
      {!open && <CommandErrorNotice state={respond.state} onRetry={retry} className="mt-4" />}

      <Sheet open={declineOpen} onOpenChange={setDeclineOpen}>
        <SheetContent title="Not available?" description="Optional: tell Arth why. This helps us send better offers.">
          <fieldset>
            <legend className="sr-only">Reason</legend>
            <div className="grid grid-cols-2 gap-2">
              {DECLINE_REASONS.map((r) => (
                <label
                  key={r.id}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center justify-center rounded-btn border px-3 text-center text-[15px] font-medium',
                    reason === r.id ? 'border-primary bg-primary-soft text-primary' : 'border-[var(--border-strong)]',
                  )}
                >
                  <input type="radio" name="decline" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="sr-only" />
                  {r.label}
                </label>
              ))}
            </div>
          </fieldset>
          <CommandErrorNotice state={respond.state} onRetry={retry} className="mt-4" />
          <Button block size="lg" className="mt-5" onClick={() => answer(false, reason)} loading={respond.pending}>
            Send
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={cancelOpen} onOpenChange={setCancelOpen}>
        <SheetContent title="Cancel availability?" description="Arth will not consider you for this job. You can't undo this for this offer.">
          <CommandErrorNotice state={respond.state} onRetry={retry} className="mb-4" />
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button variant="destructive" size="lg" className="flex-1" onClick={() => answer(false)} loading={respond.pending}>
              Yes, cancel
            </Button>
            <Button variant="secondary" size="lg" className="flex-1" onClick={() => setCancelOpen(false)}>
              Keep my response
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function StatusBlock({
  status,
  offerJobId,
  respondedAt,
  reason,
  onCancel,
  clock,
}: {
  status: string;
  offerJobId?: string;
  respondedAt?: string;
  reason?: DeclineReason;
  onCancel: () => void;
  clock: string;
}) {
  switch (status) {
    case 'interested':
      return (
        <Notice
          tone="primary"
          icon={Hourglass}
          title="Response received. Waiting for confirmation."
          live="polite"
          action={
            <Button variant="link" onClick={onCancel} className="text-[14px]">
              Cancel availability
            </Button>
          }
        >
          You said you're available{respondedAt ? ` (${formatDayTime(respondedAt, clock)})` : ''}. This is not a confirmed job yet. We'll tell you here and in
          Notifications.
        </Notice>
      );
    case 'selected':
      return (
        <Notice
          tone="success"
          icon={CalendarCheck}
          title="Job confirmed"
          live="polite"
          action={
            offerJobId && (
              <Button asChild>
                <Link to={`/work/${offerJobId}`}>View my work</Link>
              </Button>
            )
          }
        >
          Arth confirmed this job for you. Full instructions are in My work.
        </Notice>
      );
    case 'not_selected':
      return (
        <Notice tone="neutral" icon={UserSwitch} title="Assigned to another vendor" live="polite">
          Thank you for responding. You don't need to do anything. New offers will appear under Offers.
        </Notice>
      );
    case 'expired':
      return (
        <Notice tone="neutral" icon={ClockCountdown} title="This offer has expired" live="polite">
          The time to respond has passed, so you can't respond any more. Check Offers for new work.
        </Notice>
      );
    case 'withdrawn':
      return (
        <Notice tone="neutral" icon={XCircle} title="Offer cancelled" live="polite">
          Arth cancelled this offer. It's no longer available. You don't need to do anything.
        </Notice>
      );
    case 'declined':
      return (
        <Notice tone="neutral" icon={Prohibit} title="You said you're not available">
          {reason === 'cancelled_availability' ? 'You cancelled your availability.' : 'Thanks for letting Arth know.'} This offer is closed for you.
        </Notice>
      );
    default:
      return null;
  }
}
