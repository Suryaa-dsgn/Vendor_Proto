import * as React from 'react';
import { Link, Outlet, useParams } from 'react-router-dom';
import { CaretDown, CaretRight, ClockCountdown, MapPin, ShieldCheck, Tray } from '@phosphor-icons/react';
import { useWorld } from '@/app/store-context';
import { groupOffers, isOfferOpen } from '@/domain/selectors';
import type { VendorOffer, World } from '@/domain/types';
import { formatDayTime, formatDuration, minutesUntil } from '@/lib/format';
import { cn } from '@/lib/utils';
import { EmptyState, Money, OfferStatusBadge, SectionHeading } from '@/components/patterns';
import { DetailPlaceholder, PageTitle, SplitView } from '../shared/SplitView';

export function effectiveOfferStatus(w: World, o: VendorOffer) {
  if ((o.status === 'delivered' || o.status === 'viewed') && !isOfferOpen(w, o)) return 'expired' as const;
  return o.status;
}

function OfferCard({ offer, active }: { offer: VendorOffer; active: boolean }) {
  const clock = useWorld((w) => w.clock);
  const status = useWorld((w) => effectiveOfferStatus(w, offer));
  const open = status === 'delivered' || status === 'viewed';
  const left = minutesUntil(offer.responseDeadlineISO, clock);
  return (
    <li>
      <Link
        to={`/offers/${offer.id}`}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group block rounded-card border bg-background p-4 shadow-card transition-[border-color,box-shadow] hover:border-[var(--border-strong)] sm:p-5',
          active ? 'border-primary ring-1 ring-primary' : 'border-border',
        )}
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <OfferStatusBadge status={status} />
          <span className="text-label text-muted-foreground">{offer.ref}</span>
        </div>
        <h3 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">{offer.serviceLabel}</h3>
        <p className="mt-1 flex items-start gap-1.5 text-body text-muted-foreground">
          <MapPin size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{offer.officeLabel}</span>
        </p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <Money amount={offer.payoutINR} label="Your payout" />
          {open && (
            <span className="inline-flex items-center gap-1.5 text-label text-foreground">
              <ClockCountdown size={17} aria-hidden />
              Respond by {formatDayTime(offer.responseDeadlineISO, clock)}
              <span className="text-muted-foreground">({formatDuration(Math.max(left, 0))} left)</span>
            </span>
          )}
        </div>
        <span className="mt-4 flex items-center justify-between rounded-[10px] bg-surface px-3.5 py-2.5 text-[15px] font-semibold text-primary group-hover:bg-primary-soft">
          {open ? 'View offer' : 'View details'}
          <CaretRight size={18} aria-hidden />
        </span>
      </Link>
    </li>
  );
}

export function OffersList() {
  const { offerId } = useParams();
  const groups = useWorld((w) => groupOffers(w, w.activeVendorId));
  const [showPast, setShowPast] = React.useState(false);

  return (
    <div>
      <PageTitle
        title="New offers"
        subtitle={
          groups.available.length === 0
            ? 'No offers waiting for your answer.'
            : `${groups.available.length} ${groups.available.length === 1 ? 'offer needs' : 'offers need'} your answer`
        }
      />
      <p className="mb-5 flex items-center gap-2 text-label text-muted-foreground">
        <ShieldCheck size={18} aria-hidden /> Only jobs offered to you appear here.
      </p>

      {groups.available.length > 0 ? (
        <ul className="mb-8 space-y-3" aria-label="Available offers">
          {groups.available.map((o) => (
            <OfferCard key={o.id} offer={o} active={o.id === offerId} />
          ))}
        </ul>
      ) : (
        <div className="mb-8">
          <EmptyState icon={Tray} title="No new offers right now" body="When Arth sends you an offer, it will appear here and in Notifications." />
        </div>
      )}

      {groups.waiting.length > 0 && (
        <section className="mb-8" aria-labelledby="waiting-h">
          <SectionHeading id="waiting-h" count={groups.waiting.length}>
            Waiting for assignment
          </SectionHeading>
          <p className="-mt-2 mb-3 text-label text-muted-foreground">You said you're available. Arth will confirm here.</p>
          <ul className="space-y-3">
            {groups.waiting.map((o) => (
              <OfferCard key={o.id} offer={o} active={o.id === offerId} />
            ))}
          </ul>
        </section>
      )}

      {groups.past.length > 0 && (
        <section aria-labelledby="past-h">
          <button
            type="button"
            onClick={() => setShowPast((s) => !s)}
            aria-expanded={showPast}
            className="flex h-11 w-full items-center gap-2 text-left text-[15px] font-semibold"
          >
            <span id="past-h">Past offers</span>
            <span className="tabular rounded-full bg-surface px-2 text-label font-medium text-muted-foreground">{groups.past.length}</span>
            <CaretDown size={18} className={cn('ml-auto transition-transform', showPast && 'rotate-180')} aria-hidden />
          </button>
          {showPast && (
            <ul className="mt-2 space-y-3">
              {groups.past.map((o) => (
                <OfferCard key={o.id} offer={o} active={o.id === offerId} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

export function OffersLayout() {
  const { offerId } = useParams();
  return <SplitView list={<OffersList />} detail={<Outlet />} hasDetail={!!offerId} />;
}

export function OffersIndexPanel() {
  return <DetailPlaceholder icon={<Tray size={32} weight="duotone" />} title="Select an offer" body="Open an offer to see the office, work and payout, and to respond." />;
}
