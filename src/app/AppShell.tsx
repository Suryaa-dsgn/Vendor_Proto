import * as React from 'react';
import { Link, NavLink, Outlet, useLocation, useMatches } from 'react-router-dom';
import { Bell, Briefcase, Flask, Tray, UserCircle, WifiSlash, type Icon } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { groupOffers, selectVendorProfile, unreadCount } from '@/domain/selectors';
import { useConnection, useWorld } from './store-context';
import { DEMO_ENABLED, openDemoControls } from './env';

export function Wordmark({ compact }: { compact?: boolean }) {
  // Temporary neutral monogram + text wordmark. NOT the official Arth logo (see BRAND_REVIEW_NEEDED.md).
  return (
    <span className="inline-flex items-center gap-2" aria-label="Arth vendor">
      <span aria-hidden className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] bg-foreground text-[15px] font-bold text-background">
        A
      </span>
      {!compact && (
        <span className="text-[18px] font-semibold tracking-[-0.02em]">
          Arth <span className="font-normal text-muted-foreground">Vendor</span>
        </span>
      )}
    </span>
  );
}

function DemoChip({ className }: { className?: string }) {
  if (!DEMO_ENABLED) {
    return <span className={cn('rounded-md border border-dashed border-[var(--border-strong)] px-2 py-0.5 text-[12px] font-medium text-muted-foreground', className)}>Demo</span>;
  }
  return (
    <button
      type="button"
      onClick={openDemoControls}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-[var(--border-strong)] px-3 text-[13px] font-medium text-muted-foreground hover:bg-surface',
        className,
      )}
      aria-label="Demo mode: open prototype controls (not part of the vendor app)"
    >
      <Flask size={16} aria-hidden /> Demo
    </button>
  );
}

function useNavCounts() {
  return useWorld((w) => ({
    offers: groupOffers(w, w.activeVendorId).available.length,
    unread: unreadCount(w, w.activeVendorId),
  }));
}

function OfflineBanner() {
  const { offline, flaky } = useConnection();
  if (!offline && !flaky) return null;
  return (
    <div
      role="status"
      className={cn(
        'flex items-center justify-center gap-2 px-4 py-2 text-center text-[14px] font-medium',
        offline ? 'bg-foreground text-background' : 'bg-warning-soft text-warning',
      )}
    >
      <WifiSlash size={18} aria-hidden />
      {offline ? "Connection lost. You can look around, but changes can't be sent until you're back online." : 'Weak connection. If sending fails, tap Try again.'}
    </div>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: Icon;
  badge?: number;
  dot?: boolean;
}

function SideNav({ items }: { items: NavItem[] }) {
  const name = useWorld((w) => selectVendorProfile(w, w.activeVendorId)?.name);
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-border bg-background px-4 py-5 lg:flex" aria-label="Main">
      <Link to="/work" className="mb-8 px-2">
        <Wordmark />
      </Link>
      <nav className="flex flex-col gap-1">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            className={({ isActive }) =>
              cn(
                'flex h-11 items-center gap-3 rounded-[10px] px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground',
                isActive && 'bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary',
              )
            }
          >
            {({ isActive }) => (
              <>
                <it.icon size={22} weight={isActive ? 'fill' : 'regular'} aria-hidden />
                <span className="flex-1">{it.label}</span>
                {!!it.badge && (
                  <span className="tabular min-w-6 rounded-full bg-primary px-1.5 text-center text-[12px] font-semibold leading-6 text-primary-foreground" aria-label={`${it.badge} new`}>
                    {it.badge}
                  </span>
                )}
                {it.dot && <span className="h-2 w-2 rounded-full bg-destructive" aria-label="unread" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-3 px-2">
        <DemoChip />
        <p className="text-label text-muted-foreground">
          Signed in as <span className="font-medium text-foreground">{name}</span> (fictional demo vendor)
        </p>
      </div>
    </aside>
  );
}

function MobileTopBar({ unread, compact }: { unread: number; compact?: boolean }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden">
      <Link to="/work" className="mr-auto" aria-label="Arth vendor home">
        <Wordmark compact={compact} />
      </Link>
      <DemoChip />
      <Link
        to="/notifications"
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell size={22} />
        {unread > 0 && <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-destructive" />}
      </Link>
    </header>
  );
}

function BottomNav({ items }: { items: NavItem[] }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[var(--safe-bottom)] backdrop-blur lg:hidden"
      aria-label="Main"
    >
      <ul className="mx-auto flex max-w-md">
        {items.map((it) => (
          <li key={it.to} className="flex-1">
            <NavLink
              to={it.to}
              className={({ isActive }) =>
                cn('flex h-16 flex-col items-center justify-center gap-0.5 text-[13px] font-medium text-muted-foreground', isActive && 'text-primary')
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <it.icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden />
                    {!!it.badge && (
                      <span className="tabular absolute -right-2.5 -top-1.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-[11px] font-semibold leading-[18px] text-primary-foreground">
                        {it.badge}
                      </span>
                    )}
                  </span>
                  <span>
                    {it.label}
                    {!!it.badge && <span className="sr-only">, {it.badge} new</span>}
                  </span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function AppShell() {
  const { offers, unread } = useNavCounts();
  const matches = useMatches();
  const location = useLocation();
  const isDetail = matches.some((m) => (m.handle as { detail?: boolean } | undefined)?.detail);

  React.useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) window.scrollTo(0, 0);
  }, [location.pathname]);

  const desktop: NavItem[] = [
    { to: '/work', label: 'My work', icon: Briefcase },
    { to: '/offers', label: 'Offers', icon: Tray, badge: offers },
    { to: '/notifications', label: 'Notifications', icon: Bell, dot: unread > 0 },
    { to: '/account', label: 'Account', icon: UserCircle },
  ];
  const mobile: NavItem[] = [
    { to: '/work', label: 'My work', icon: Briefcase },
    { to: '/offers', label: 'Offers', icon: Tray, badge: offers },
    { to: '/account', label: 'Account', icon: UserCircle },
  ];

  return (
    <div className="flex min-h-dvh bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow-raised">
        Skip to content
      </a>
      <SideNav items={desktop} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar unread={unread} compact={isDetail} />
        <OfflineBanner />
        <main id="main" className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-[calc(96px+var(--safe-bottom))] pt-4 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          <Outlet />
        </main>
      </div>
      <BottomNav items={mobile} />
    </div>
  );
}
