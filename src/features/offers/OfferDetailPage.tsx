import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  CheckCircle,
  ClockCountdown,
  HourglassMedium,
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
import type { DeclineReason, VendorOffer } from '@/domain/types';
import { formatDayTime, formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CommandErrorNotice, DetailHeader, EmptyState } from '@/components/patterns';
import { Disclosure, DisclosureGroup, Facts, Hero } from '@/components/layout';
import { useCommand } from '@/components/use-command';
import { RespondBy, effectiveOfferStatus } from './OffersPage';

const DECLINE_REASONS: { id: DeclineReason; label: string }[] = [
  { id: 'busy', label: 'Busy' },
  { id: 'too_far', label: 'Too far' },
  { id: 'cant_finish_on_time', label: "Can't finish on time" },
  { id: 'other', label: 'Other' },
];

function OfferFacts({ offer, clock, open }: { offer: VendorOffer; clock: string; open: boolean }) {
  return (
    <Facts
      items={[
        { label: 'You earn', value: formatINR(offer.payoutINR), emphasis: true },
        { label: 'Finish work by', value: formatDayTime(offer.deadlineISO, clock) },
        { label: 'Time needed', value: offer.estimatedTurnaround },
        ...(open ? [] : [{ label: 'Answer was due', value: formatDayTime(offer.responseDeadlineISO, clock) }]),
      ]}
    />
  );
}

function Scope({ offer }: { offer: VendorOffer }) {
  return (
    <>
      <p className="text-body">{offer.description}</p>
      {offer.prerequisites.length > 0 && (
        <>
          <h3 className="mb-1.5 mt-4 text-[15px] font-semibold">Before you go</h3>
          <ul className="space-y-1.5">
            {offer.prerequisites.map((p) => (
              <li key={p} className="flex gap-2 text-body">
                <CheckCircle size={18} className="mt-1 shrink-0 text-muted-foreground" aria-hidden /> {p}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 flex items-start gap-2 text-label text-muted-foreground">
        <LockSimple size={18} className="mt-0.5 shrink-0" aria-hidden />
        The exact counter and document details are shared only after Arth confirms the job for you.
      </p>
    </>
  );
}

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
        <EmptyState
          icon={Info}
          title="We couldn't find this offer"
          body="It may not be offered to you, or the link is wrong."
          action={
            <Button asChild variant="secondary">
              <Link to="/offers">See my offers</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const open = status === 'delivered' || status === 'viewed';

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

  const header = (
    <DetailHeader
      title={offer.serviceLabel}
      eyebrow={
        <span className="tabular">
          {offer.ref} · {offer.broadArea}
        </span>
      }
      backTo="/offers"
      backLabel="Back to offers"
      mobileOnlyBack
    />
  );

  // ---------------- Open: decide ----------------
  if (open) {
    return (
      <div className="pb-36 lg:pb-0">
        {header}
        <div className="mb-4 rounded-[14px] bg-surface px-4 py-3">
          <RespondBy offer={offer} clock={clock} />
        </div>
        <OfferFacts offer={offer} clock={clock} open />
        <p className="mt-4 flex items-start gap-2 px-1 text-[16px] font-medium">
          <MapPin size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 break-words">{offer.officeLabel}</span>
        </p>

        <section aria-labelledby="scope-h" className="mt-6 px-1">
          <h2 id="scope-h" className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
            <ListChecks size={20} aria-hidden /> What you'll do
          </h2>
          <Scope offer={offer} />
        </section>

        <div className="fixed inset-x-0 bottom-[calc(64px+var(--safe-bottom))] z-20 border-t border-border bg-background/95 px-4 pb-3 pt-3 backdrop-blur lg:static lg:mt-7 lg:rounded-[16px] lg:border lg:bg-surface lg:p-4 lg:backdrop-blur-none">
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
            <p className="mt-2 text-center text-label text-muted-foreground">Being available doesn't guarantee assignment. Arth confirms one vendor.</p>
          </div>
        </div>
        {declineSheet()}
      </div>
    );
  }

  // ---------------- Answered / closed: outcome first, offer details on demand ----------------
  return (
    <div>
      {header}
      {renderOutcome()}
      <CommandErrorNotice state={respond.state} onRetry={retry} className="mt-4" />
      <DisclosureGroup className="mt-6">
        <Disclosure icon={Info} title="Offer details" meta={`${formatINR(offer.payoutINR)} · ${offer.officeLabel}`} defaultOpen={status === 'interested'}>
          <OfferFacts offer={offer} clock={clock} open={false} />
          <p className="mt-4 flex items-start gap-2 text-[16px] font-medium">
            <MapPin size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 break-words">{offer.officeLabel}</span>
          </p>
          <div className="mt-4">
            <Scope offer={offer} />
          </div>
        </Disclosure>
      </DisclosureGroup>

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

  function declineSheet() {
    return (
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
    );
  }

  function renderOutcome() {
    const o = offer!;
    switch (status) {
      case 'interested':
        return (
          <Hero tone="waiting" icon={HourglassMedium} eyebrow="Not a job yet" title="Response received. Waiting for confirmation." live>
            <ol className="mt-1 space-y-2.5" aria-label="What happens next">
              <li className="flex gap-2.5">
                <Check size={20} weight="bold" className="mt-0.5 shrink-0 text-success" aria-hidden />
                <span>
                  You said you're available{o.respondedAt ? ` (${formatDayTime(o.respondedAt, clock)})` : ''}.
                </span>
              </li>
              <li className="flex gap-2.5">
                <HourglassMedium size={20} weight="bold" className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
                <span>Arth picks one vendor for this job.</span>
              </li>
              <li className="flex gap-2.5">
                <ArrowRight size={20} weight="bold" className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
                <span>If it's you, it appears in My work. Either way, we'll tell you here and in Notifications.</span>
              </li>
            </ol>
            <Button variant="link" onClick={() => setCancelOpen(true)} className="mt-3 text-[15px] text-destructive">
              Cancel availability
            </Button>
          </Hero>
        );
      case 'selected':
        return (
          <Hero
            tone="success"
            icon={CalendarCheck}
            eyebrow="Arth chose you"
            title="Job confirmed"
            live
            actions={
              o.jobId && (
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <Link to={`/work/${o.jobId}`}>
                    Go to job <ArrowRight size={18} aria-hidden />
                  </Link>
                </Button>
              )
            }
          >
            The full instructions and office details are now in My work. This page is just the record of the offer.
          </Hero>
        );
      case 'not_selected':
        return (
          <Hero tone="neutral" icon={UserSwitch} eyebrow="Offer closed" title="Assigned to another vendor" live>
            Thank you for answering. You don't need to do anything. New offers appear under Offers.
          </Hero>
        );
      case 'expired':
        return (
          <Hero tone="neutral" icon={ClockCountdown} eyebrow="Offer closed" title="This offer has expired" live actions={<OpenOffersLink />}>
            The time to answer has passed, so you can't respond any more.
          </Hero>
        );
      case 'withdrawn':
        return (
          <Hero tone="neutral" icon={XCircle} eyebrow="Offer closed" title="Offer cancelled" live actions={<OpenOffersLink />}>
            Arth cancelled this offer. It's no longer available. You don't need to do anything.
          </Hero>
        );
      case 'declined':
        return (
          <Hero tone="neutral" icon={Prohibit} eyebrow="Offer closed" title="You said you're not available">
            {o.declineReason === 'cancelled_availability' ? 'You cancelled your availability.' : 'Thanks for letting Arth know.'} This offer is closed for you.
          </Hero>
        );
      default:
        return null;
    }
  }
}

function OpenOffersLink() {
  return (
    <Button asChild variant="secondary" className="w-full sm:w-auto">
      <Link to="/offers">See open offers</Link>
    </Button>
  );
}
