import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowsClockwise,
  CheckCircle,
  ClockCountdown,
  Hourglass,
  Info,
  MagnifyingGlass,
  Package,
  PersonSimpleWalk,
  Prohibit,
  SealCheck,
  Truck,
  Tray,
  UserSwitch,
  WarningCircle,
  WifiSlash,
  XCircle,
  type Icon,
} from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import { formatINR } from '@/lib/format';
import { JOB_STATUS_LABEL, JOB_STATUS_TONE, type Tone } from '@/domain/selectors';
import type { EvidenceFileMeta, JobStatus, OfferStatus } from '@/domain/types';
import { previewUrl } from '@/mock/previews';
import { Badge } from './ui/primitives';
import { Button } from './ui/button';
import type { CommandState } from './use-command';

export function SampleTag({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center rounded border border-dashed border-[var(--border-strong)] px-1.5 text-[12px] font-medium leading-5 text-muted-foreground', className)}
      title="Fictional sample value for this prototype"
    >
      Sample
    </span>
  );
}

export function Money({ amount, size = 'md', label }: { amount: number; size?: 'md' | 'lg'; label?: string }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-1">
      {label && <span className="text-label text-muted-foreground">{label}</span>}
      <span className={cn('tabular font-semibold tracking-[-0.01em]', size === 'lg' ? 'text-[22px]' : 'text-[17px]')}>{formatINR(amount)}</span>
      <SampleTag />
    </span>
  );
}

const JOB_ICON: Record<JobStatus, Icon> = {
  confirmed: CheckCircle,
  ready_to_start: CheckCircle,
  in_progress: PersonSimpleWalk,
  evidence_submitted: ClockCountdown,
  under_ops_review: MagnifyingGlass,
  changes_requested: WarningCircle,
  qc_approved: SealCheck,
  physical_handover_pending: Package,
  handed_to_arth: Truck,
  awaiting_arth_closeout: Tray,
  completed: CheckCircle,
  cancelled: XCircle,
  reassigned: UserSwitch,
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const I = JOB_ICON[status];
  return (
    <Badge tone={JOB_STATUS_TONE[status]}>
      <I size={15} weight="bold" aria-hidden />
      {JOB_STATUS_LABEL[status]}
    </Badge>
  );
}

const OFFER_BADGE: Record<OfferStatus, { label: string; tone: Tone; icon: Icon }> = {
  delivered: { label: 'New', tone: 'primary', icon: Info },
  viewed: { label: 'Open', tone: 'primary', icon: Info },
  interested: { label: 'Waiting for confirmation', tone: 'neutral', icon: Hourglass },
  declined: { label: 'You said not available', tone: 'neutral', icon: Prohibit },
  expired: { label: 'Expired', tone: 'neutral', icon: ClockCountdown },
  withdrawn: { label: 'Offer cancelled', tone: 'neutral', icon: XCircle },
  selected: { label: 'Job confirmed', tone: 'success', icon: CheckCircle },
  not_selected: { label: 'Assigned to another vendor', tone: 'neutral', icon: UserSwitch },
};

export function OfferStatusBadge({ status }: { status: OfferStatus }) {
  const b = OFFER_BADGE[status];
  const I = b.icon;
  return (
    <Badge tone={b.tone}>
      <I size={15} weight="bold" aria-hidden />
      {b.label}
    </Badge>
  );
}

const NOTICE_TONE: Record<Tone, string> = {
  neutral: 'bg-surface border-border',
  primary: 'bg-primary-soft border-transparent',
  success: 'bg-success-soft border-transparent',
  warning: 'bg-warning-soft border-transparent',
  danger: 'bg-destructive-soft border-transparent',
};
const NOTICE_ICON_COLOR: Record<Tone, string> = {
  neutral: 'text-muted-foreground',
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

export function Notice({
  tone = 'neutral',
  icon: I = Info,
  title,
  children,
  action,
  className,
  live,
}: {
  tone?: Tone;
  icon?: Icon;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  live?: 'polite' | 'assertive';
}) {
  return (
    <div
      className={cn('flex gap-3 rounded-[14px] border p-3.5 animate-fade-up', NOTICE_TONE[tone], className)}
      role={live === 'assertive' ? 'alert' : live ? 'status' : undefined}
    >
      <I size={22} weight="duotone" className={cn('mt-px shrink-0', NOTICE_ICON_COLOR[tone])} aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        {children && <div className={cn('text-body text-foreground/85', title && 'mt-0.5')}>{children}</div>}
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}

/** Explains a failed command and offers the single next action. */
export function CommandErrorNotice({ state, onRetry, className }: { state: CommandState; onRetry?: () => void; className?: string }) {
  if (state.status !== 'error') return null;
  if (state.kind === 'network') {
    return (
      <Notice
        tone="danger"
        icon={WifiSlash}
        title="Couldn't send. Try again."
        live="assertive"
        className={className}
        action={
          onRetry && (
            <Button size="sm" variant="secondary" onClick={onRetry}>
              <ArrowsClockwise size={18} aria-hidden /> Try again
            </Button>
          )
        }
      >
        {state.message} Your answer is kept on this screen.
      </Notice>
    );
  }
  return (
    <Notice tone="warning" icon={WarningCircle} title="This could not be done" live="assertive" className={className}>
      {state.message}
    </Notice>
  );
}

export function EmptyState({ icon: I, title, body, action }: { icon: Icon; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-border px-6 py-10 text-center">
      <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface">
        <I size={24} weight="duotone" className="text-muted-foreground" aria-hidden />
      </span>
      <p className="text-[17px] font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-body text-muted-foreground">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SectionHeading({ children, count, id }: { children: React.ReactNode; count?: number; id?: string }) {
  return (
    <h2 id={id} className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-foreground">
      {children}
      {count !== undefined && (
        <span className="tabular rounded-full bg-surface px-2 text-label font-medium text-muted-foreground" aria-label={`${count} items`}>
          {count}
        </span>
      )}
    </h2>
  );
}

export function KeyValue({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="text-label text-muted-foreground sm:w-40 sm:shrink-0 sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

/** Back + title used at the top of detail and sub pages. */
export function DetailHeader({
  title,
  backTo,
  backLabel = 'Back',
  mobileOnlyBack,
  eyebrow,
  right,
}: {
  title: string;
  backTo: string;
  backLabel?: string;
  mobileOnlyBack?: boolean;
  eyebrow?: React.ReactNode;
  right?: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="mb-4 flex items-start gap-2">
      <button
        type="button"
        onClick={() => navigate(backTo)}
        className={cn(
          '-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-surface',
          mobileOnlyBack && 'lg:hidden',
        )}
        aria-label={backLabel}
      >
        <ArrowLeft size={22} />
      </button>
      <div className={cn('min-w-0 flex-1 pt-1.5', mobileOnlyBack && 'lg:pt-0')}>
        {eyebrow && <div className="mb-0.5 text-label text-muted-foreground">{eyebrow}</div>}
        <h1 className="break-words text-[24px] font-semibold leading-tight tracking-[-0.02em] lg:text-[28px]">{title}</h1>
      </div>
      {right}
    </div>
  );
}

/** Fictional document rendered as SVG; used for sample evidence. */
export function FakeDocThumb({ label, blurry, className }: { label?: string; blurry?: boolean; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-[10px] border border-border bg-[#fbfaf6]', className)}>
      <svg viewBox="0 0 120 160" className={cn('h-full w-full', blurry && 'blur-[2.2px]')} role="img" aria-label={`${label ?? 'Document'} (fictional sample${blurry ? ', blurry' : ''})`}>
        <rect x="14" y="14" width="60" height="7" rx="2" fill="#2b3a48" opacity=".75" />
        <rect x="14" y="28" width="92" height="3" rx="1.5" fill="#8a96a3" />
        {Array.from({ length: 13 }, (_, i) => (
          <rect key={i} x="14" y={40 + i * 7.5} width={i % 4 === 3 ? 58 : 92} height="3" rx="1.5" fill="#a9b3bd" />
        ))}
        <circle cx="90" cy="138" r="12" fill="none" stroke="#2a6f63" strokeWidth="2" opacity=".55" />
        <text x="60" y="95" textAnchor="middle" fontSize="15" fontWeight="700" fill="#b42318" opacity=".18" transform="rotate(-28 60 95)">
          SAMPLE
        </text>
      </svg>
      {label && <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 text-[12px] font-medium">{label}</span>}
    </div>
  );
}

export function PhotoThumb({ file, blurry, className }: { file: EvidenceFileMeta; blurry?: boolean; className?: string }) {
  const url = file.source === 'device' ? previewUrl(file.id) : undefined;
  if (url) {
    return (
      <div className={cn('relative overflow-hidden rounded-[10px] border border-border bg-surface', className)}>
        <img src={url} alt={file.label ?? file.name} className="h-full w-full object-cover" />
        {file.label && <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 text-[12px] font-medium">{file.label}</span>}
      </div>
    );
  }
  if (file.source === 'device') {
    return (
      <div className={cn('flex flex-col items-center justify-center rounded-[10px] border border-dashed border-border bg-surface p-2 text-center text-[12px] text-muted-foreground', className)}>
        <span className="font-medium text-foreground">{file.label ?? file.name}</span>
        Preview not kept after reload (demo)
      </div>
    );
  }
  return <FakeDocThumb label={file.label} blurry={blurry} className={className} />;
}

export function TextLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} className="font-semibold text-primary underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}
