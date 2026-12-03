import { Link } from 'react-router-dom';
import {
  Bell,
  BellSlash,
  Camera,
  ChatCircleText,
  ChatsCircle,
  CheckCircle,
  ClockCountdown,
  Hourglass,
  SealCheck,
  Tray,
  UserSwitch,
  WarningCircle,
  XCircle,
  type Icon,
} from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { selectNotifications } from '@/domain/selectors';
import type { NotificationKind } from '@/domain/types';
import { formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/patterns';
import { PageTitle } from '../shared/SplitView';

const ICON: Record<NotificationKind, Icon> = {
  new_offer: Tray,
  response_received: Hourglass,
  job_confirmed: CheckCircle,
  not_selected: UserSwitch,
  offer_expired: ClockCountdown,
  offer_withdrawn: XCircle,
  changes_requested: WarningCircle,
  review_approved: SealCheck,
  arth_replied: ChatCircleText,
  handover_confirmed: SealCheck,
  job_completed: CheckCircle,
  job_cancelled: XCircle,
  proof_changes_requested: Camera,
  proof_approved: SealCheck,
  exception_decided: ChatCircleText,
  arth_message: ChatsCircle,
};

export function NotificationsPage() {
  const api = useApi();
  const clock = useWorld((w) => w.clock);
  const items = useWorld((w) => [...selectNotifications(w, w.activeVendorId)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="max-w-[720px]">
      <PageTitle
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'All caught up'}
        right={
          unread > 0 && (
            <Button variant="ghost" size="sm" onClick={() => api.markAllNotificationsRead().catch(() => undefined)}>
              Mark all read
            </Button>
          )
        }
      />
      {items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" body="Offers, confirmations and replies from Arth will appear here." />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border">
          {items.map((n) => {
            const I = ICON[n.kind];
            return (
              <li key={n.id}>
                <Link
                  to={n.link}
                  onClick={() => !n.read && api.markNotificationRead(n.id).catch(() => undefined)}
                  className={cn('flex gap-3 p-4 hover:bg-surface', !n.read && 'bg-primary-soft/50')}
                >
                  <span className={cn('mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full', n.read ? 'bg-surface' : 'bg-background')}>
                    <I size={20} weight="duotone" className={n.read ? 'text-muted-foreground' : 'text-primary'} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span className={cn('flex-1 leading-snug', n.read ? 'font-medium' : 'font-semibold')}>{n.title}</span>
                      {!n.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                    </span>
                    <span className="mt-0.5 block break-words text-body text-muted-foreground">{n.body}</span>
                    <span className="mt-1 block text-label text-muted-foreground">{formatDayTime(n.createdAt, clock)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 flex items-start gap-2 text-label text-muted-foreground">
        <BellSlash size={18} className="mt-0.5 shrink-0" aria-hidden />
        Phone notifications are optional. Everything also shows here, so the app works even if notifications are turned off.
      </p>
    </div>
  );
}
