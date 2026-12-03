/**
 * Communication entry points: Message Arth, Call Arth, Report a problem.
 * Always secondary to the job's primary action. No WhatsApp, SMS, VoIP or in-app calling.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { CaretRight, ChatsCircle, Copy, Info, Phone, PhoneSlash, WarningCircle, type Icon } from '@phosphor-icons/react';
import { likelyHasDialer, supportLine } from '@/app/support';
import { canMessage, unreadCount } from '@/domain/messaging';
import { isTerminalJob } from '@/domain/transitions';
import type { VendorJob } from '@/domain/types';
import { t } from '@/lib/strings';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Notice } from '@/components/patterns';

function ActionRow({
  icon: I,
  label,
  meta,
  to,
  onClick,
  badge,
  muted,
}: {
  icon: Icon;
  label: string;
  meta: string;
  to?: string;
  onClick?: () => void;
  badge?: React.ReactNode;
  muted?: boolean;
}) {
  const body = (
    <>
      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', muted ? 'bg-surface text-muted-foreground' : 'bg-primary-soft text-primary')}>
        <I size={20} weight="duotone" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="flex items-center gap-2 font-semibold">
          {label}
          {badge}
        </span>
        <span className="block text-label text-muted-foreground">{meta}</span>
      </span>
      <CaretRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
  const cls = 'flex min-h-14 w-full items-center gap-3 py-2.5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[10px]';
  return to ? (
    <Link to={to} className={cls} onClick={onClick}>
      {body}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {body}
    </button>
  );
}

/** The three contact actions, used in the Help sheet and the job's Help section. */
export function ContactActions({ job, onCall, onNavigate }: { job: VendorJob; onCall: () => void; onNavigate?: () => void }) {
  const unread = unreadCount(job);
  const line = supportLine();
  const open = !isTerminalJob(job.status);
  const hasMessages = job.conversation.messages.length > 0;
  return (
    <ul className="divide-y divide-border" aria-label="Contact Arth">
      {(open || hasMessages) && (
        <li>
          <ActionRow
            icon={ChatsCircle}
            label={t('comm.message')}
            meta={canMessage(job) ? t('comm.messageMeta') : t('comm.messageMetaClosed')}
            badge={unread > 0 && <Badge tone="primary" aria-label={t('comm.messageMetaNew', { n: unread })}>{unread} new</Badge>}
            to={`/work/${job.id}/messages`}
            onClick={onNavigate}
          />
        </li>
      )}
      <li>
        <ActionRow
          icon={line.status === 'configured' ? Phone : PhoneSlash}
          label={t('comm.call')}
          meta={line.status === 'configured' ? t('comm.callMeta') : t('comm.callMetaOff')}
          onClick={onCall}
          muted={line.status !== 'configured'}
        />
      </li>
      {open && (
        <li>
          <ActionRow icon={WarningCircle} label={t('comm.report')} meta={t('comm.reportMeta')} to={`/work/${job.id}/issue/new`} onClick={onNavigate} />
        </li>
      )}
    </ul>
  );
}

/** Call Arth panel. Opening the dialer is the vendor's own tap; nothing is dialled automatically. */
export function CallArthPanel({ job, onMessage }: { job?: VendorJob; onMessage?: () => void }) {
  const line = supportLine();
  const dialer = likelyHasDialer();
  const messageLink = job && canMessage(job) && (
    <Button asChild variant="secondary" block size="lg" className="mt-2">
      <Link to={`/work/${job.id}/messages`} onClick={onMessage}>
        <ChatsCircle size={20} aria-hidden /> {t('comm.message')}
      </Link>
    </Button>
  );

  if (line.status !== 'configured') {
    return (
      <div data-testid="call-unavailable">
        <Notice icon={PhoneSlash} title={<span className="flex flex-wrap items-center gap-2">{t('call.offTitle')} <Badge tone="warning">{t('call.offBadge')}</Badge></span>}>
          {t('call.offBody')}
        </Notice>
        <div className="mt-4">{messageLink}</div>
      </div>
    );
  }

  async function copy() {
    if (line.status !== 'configured') return;
    try {
      await navigator.clipboard.writeText(line.tel);
      toast.success(t('call.copied'));
    } catch {
      toast(line.display);
    }
  }

  return (
    <div>
      <p className="text-body">{t('call.body')}</p>
      <p className="mt-3 flex gap-2 rounded-[12px] bg-surface p-3 text-label text-foreground/85">
        <Info size={18} className="mt-px shrink-0 text-muted-foreground" aria-hidden />
        {t('call.rules')}
      </p>
      {!dialer && (
        <div className="mt-4">
          <p className="tabular text-[22px] font-semibold" aria-label={`Arth support number ${line.display}`}>
            {line.display}
          </p>
          <p className="mt-1 text-label text-muted-foreground">{t('call.desktop')}</p>
        </div>
      )}
      {line.hours && <p className="mt-2 text-label text-muted-foreground">{t('call.hours', { hours: line.hours })}</p>}
      <div className="mt-4">
        {/* A plain tel: link: the device's normal dialer opens; no microphone, no VoIP, no auto-dial. */}
        <Button asChild block size="lg" variant={dialer ? 'primary' : 'secondary'}>
          <a href={`tel:${line.tel}`} data-testid="call-link">
            <Phone size={20} aria-hidden /> {dialer ? t('call.cta', { number: line.display }) : t('call.desktopCta')}
          </a>
        </Button>
        {!dialer && (
          <Button variant="ghost" block className="mt-2" onClick={copy}>
            <Copy size={18} aria-hidden /> {t('call.copy')}
          </Button>
        )}
        {messageLink}
      </div>
    </div>
  );
}

/** Job Help sheet: Message Arth, Call Arth, Report a problem. */
export function JobHelpSheet({ job, open, onOpenChange, initialView = 'menu' }: { job: VendorJob; open: boolean; onOpenChange: (o: boolean) => void; initialView?: 'menu' | 'call' }) {
  const [view, setView] = React.useState<'menu' | 'call'>(initialView);
  React.useEffect(() => {
    if (open) setView(initialView);
  }, [open, initialView]);
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {view === 'call' ? (
        <SheetContent title={t('call.title')}>
          <CallArthPanel job={job} onMessage={close} />
          {initialView === 'menu' && (
            <Button variant="link" className="mt-3" onClick={() => setView('menu')}>
              Back to Help
            </Button>
          )}
        </SheetContent>
      ) : (
        <SheetContent title={t('comm.helpTitle', { ref: job.ref })} description={t('comm.helpIntro')}>
          <ContactActions job={job} onCall={() => setView('call')} onNavigate={close} />
          <p className="mt-3 text-label text-muted-foreground">{t('comm.onlyArth')}</p>
          <p className="mt-3 text-label">
            <Link to="/account/help" onClick={close} className="font-semibold text-primary underline-offset-4 hover:underline">
              {t('comm.faq')}
            </Link>
          </p>
        </SheetContent>
      )}
    </Sheet>
  );
}

/** Account-level Call Arth (no job context). */
export function CallArthSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={t('call.title')}>
        <CallArthPanel />
      </SheetContent>
    </Sheet>
  );
}
