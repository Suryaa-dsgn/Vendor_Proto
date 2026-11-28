import { Link, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle, ClockCountdown, HourglassMedium, MapPin, Prohibit, Tray, UserSwitch, XCircle, type Icon } from '@phosphor-icons/react';
import { useWorld } from '@/app/store-context';
import { groupOffers, isOfferOpen } from '@/domain/selectors';
import type { OfferStatus, VendorOffer, World } from '@/domain/types';
import { formatDay, formatDayTime, formatDuration, formatINR, minutesUntil } from '@/lib/format';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/patterns';
import { Eyebrow, Row, RowIcon, RowList, Segmented } from '@/components/layout';
import { DetailPlaceholder, PageTitle, SplitView } from '../shared/SplitView';

export function effectiveOfferStatus(w: World, o: VendorOffer) {
  if ((o.status === 'delivered' || o.status === 'viewed') && !isOfferOpen(w, o)) return 'expired' as const;
  return o.status;
}

/** Time left to respond, with an urgent variant under 30 minutes (text says "soon" so it is not colour-only). */
export function RespondBy({ offer, clock, className }: { offer: VendorOffer; clock: string; className?: string }) {
  const left = Math.max(minutesUntil(offer.responseDeadlineISO, clock), 0);
  const urgent = left <= 30;
  return (
    <span className={cn('inline-flex items-center gap-1.5', urgent ? 'font-semibold text-warning' : 'text-foreground', className)}>
      <ClockCountdown size={18} weight={urgent ? 'fill' : 'regular'} aria-hidden />
      <span>
        {urgent ? 'Closes soon: ' : 'Answer within '}
        <span className="tabular">{formatDuration(left)}</span>
        <span className="font-normal text-muted-foreground"> · by {formatDayTime(offer.responseDeadlineISO, clock)}</span>
      </span>
    </span>
  );
}

/** Available offer: service -> where -> payout + expiry -> one clear CTA. */
function OfferCard({ offer, active, clock }: { offer: VendorOffer; active: boolean; clock: string }) {
  return (
    <li>
      <Link
        to={`/offers/${offer.id}`}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group block rounded-[20px] border bg-background p-5 shadow-card transition-[border-color,box-shadow] hover:border-[var(--border-strong)] hover:shadow-raised',
          active ? 'border-primary ring-1 ring-primary' : 'border-border',
        )}
      >
        <p className="text-label font-semibold text-primary">
          New · <span className="tabular">{offer.ref}</span>
        </p>
        <h3 className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em]">{offer.serviceLabel}</h3>
        <p className="mt-1.5 flex items-start gap-1.5 text-body text-muted-foreground">
          <MapPin size={18} className="mt-1 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{offer.officeLabel}</span>
        </p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-t border-border pt-4">
          <span>
            <span className="block text-label text-muted-foreground">You earn</span>
            <span className="tabular text-[24px] font-semibold leading-tight tracking-[-0.02em]">{formatINR(offer.payoutINR)}</span>
          </span>
          <RespondBy offer={offer} clock={clock} className="text-label" />
        </div>
        <span className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-btn bg-primary px-4 text-[16px] font-semibold text-primary-foreground group-hover:bg-primary-hover">
          View offer <ArrowRight size={18} aria-hidden />
        </span>
      </Link>
    </li>
  );
}

const HISTORY: Record<OfferStatus, { label: string; icon: Icon; tone: 'neutral' | 'success' }> = {
  delivered: { label: 'Expired', icon: ClockCountdown, tone: 'neutral' },
  viewed: { label: 'Expired', icon: ClockCountdown, tone: 'neutral' },
  interested: { label: 'Waiting for confirmation', icon: HourglassMedium, tone: 'neutral' },
  declined: { label: 'You said not available', icon: Prohibit, tone: 'neutral' },
  expired: { label: 'Expired', icon: ClockCountdown, tone: 'neutral' },
  withdrawn: { label: 'Cancelled by Arth', icon: XCircle, tone: 'neutral' },
  selected: { label: 'Job confirmed', icon: CheckCircle, tone: 'success' },
  not_selected: { label: 'Assigned to another vendor', icon: UserSwitch, tone: 'neutral' },
};

export function OffersList() {
  const { offerId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const view = params.get('view') === 'history' ? 'history' : 'open';
  const clock = useWorld((w) => w.clock);
  const groups = useWorld((w) => groupOffers(w, w.activeVendorId));
  const n = groups.available.length;

  return (
    <div>
      <PageTitle
        title="Offers"
        subtitle={<span className="font-medium text-foreground/80">{n === 0 ? 'No offers waiting for your answer' : `${n} ${n === 1 ? 'offer needs' : 'offers need'} your answer`}</span>}
      />
      <div className="mb-5">
        <Segmented
          label="Show"
          items={[
            { to: location.pathname, label: 'Open', active: view === 'open' },
            { to: `${location.pathname}?view=history`, label: 'History', count: groups.past.length, active: view === 'history' },
          ]}
        />
      </div>

      {view === 'open' ? (
        <div className="space-y-7">
          <section aria-labelledby="avail-h">
            <Eyebrow id="avail-h">Available now</Eyebrow>
            {n > 0 ? (
              <ul className="space-y-3" aria-label="Available offers">
                {groups.available.map((o) => (
                  <OfferCard key={o.id} offer={o} active={o.id === offerId} clock={clock} />
                ))}
              </ul>
            ) : (
              <EmptyState icon={Tray} title="No new offers right now" body="When Arth sends you an offer, it appears here and in Notifications. Only jobs offered to you are shown." />
            )}
          </section>

          {groups.waiting.length > 0 && (
            <section aria-labelledby="waiting-h">
              <Eyebrow id="waiting-h" count={groups.waiting.length}>
                Waiting for confirmation
              </Eyebrow>
              <p className="-mt-1 mb-2 text-label text-muted-foreground">You said you're available. This is not a job yet. Arth confirms one vendor.</p>
              <RowList quiet label="Offers waiting for confirmation">
                {groups.waiting.map((o) => (
                  <Row
                    key={o.id}
                    to={`/offers/${o.id}`}
                    active={o.id === offerId}
                    muted
                    leading={<RowIcon icon={HourglassMedium} />}
                    title={o.serviceLabel}
                    meta={
                      <>
                        <span className="tabular">{o.ref}</span> · {formatINR(o.payoutINR)}
                        {o.respondedAt && <> · you answered {formatDayTime(o.respondedAt, clock)}</>}
                      </>
                    }
                  />
                ))}
              </RowList>
            </section>
          )}
        </div>
      ) : groups.past.length === 0 ? (
        <EmptyState icon={Tray} title="No past offers" body="Offers you answered, missed or that closed are kept here as a record." />
      ) : (
        <>
          <p className="mb-2 text-label text-muted-foreground">A record of offers. Confirmed jobs open in My work.</p>
          <RowList quiet label="Past offers">
            {groups.past.map((o) => {
              const status = o.status === 'delivered' || o.status === 'viewed' ? 'expired' : o.status;
              const h = HISTORY[status];
              const toJob = status === 'selected' && o.jobId;
              return (
                <Row
                  key={o.id}
                  to={toJob ? `/work/${o.jobId}` : `/offers/${o.id}?view=history`}
                  active={o.id === offerId}
                  muted
                  ariaLabel={toJob ? `${o.serviceLabel}, ${o.ref}, job confirmed. Go to job` : undefined}
                  leading={<RowIcon icon={h.icon} tone={h.tone} />}
                  title={o.serviceLabel}
                  meta={
                    <>
                      <span className="tabular">{o.ref}</span> · {h.label} · {formatDay(o.respondedAt ?? o.responseDeadlineISO, clock)}
                    </>
                  }
                  trailing={toJob ? <span className="hidden text-label font-semibold text-primary xs:inline">Go to job</span> : undefined}
                />
              );
            })}
          </RowList>
        </>
      )}
    </div>
  );
}

export function OffersLayout() {
  const { offerId } = useParams();
  return <SplitView list={<OffersList />} detail={<Outlet />} hasDetail={!!offerId} />;
}

export function OffersIndexPanel() {
  return <DetailPlaceholder icon={<Tray size={32} weight="duotone" />} title="Select an offer" body="Open an offer to see the work, where it is and what you earn, and to answer." />;
}
