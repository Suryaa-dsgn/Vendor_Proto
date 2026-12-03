/**
 * Structural building blocks for the redesigned vendor screens.
 * Each block has ONE job, so screens stop stacking identical bordered cards:
 *  - Hero:        the single "what happened / what to do now" module, tone by behaviour
 *  - RowList/Row: compact, divided list rows (lower-priority jobs, offers, history)
 *  - Disclosure:  progressive disclosure for secondary job information
 *  - Segmented:   Active / History style filters (links, so they are shareable and back-able)
 *  - StageList:   vendor-facing progress that never "restarts" after QC rework
 *  - Facts:       a compact grid of key numbers (payout, deadlines)
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { CaretDown, CaretRight, Check, Circle, HourglassMedium, Pause, type Icon } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';
import type { JourneyStage } from '@/domain/selectors';

export type HeroTone = 'action' | 'rework' | 'waiting' | 'success' | 'neutral';

const HERO_TONE: Record<HeroTone, { box: string; eyebrow: string; icon: string }> = {
  action: { box: 'bg-primary-soft', eyebrow: 'text-primary', icon: 'bg-primary text-primary-foreground' },
  rework: { box: 'bg-warning-soft', eyebrow: 'text-warning', icon: 'bg-warning text-white' },
  waiting: { box: 'bg-surface', eyebrow: 'text-muted-foreground', icon: 'bg-background text-muted-foreground ring-1 ring-border' },
  success: { box: 'bg-success-soft', eyebrow: 'text-success', icon: 'bg-success text-white' },
  neutral: { box: 'bg-surface', eyebrow: 'text-muted-foreground', icon: 'bg-background text-muted-foreground ring-1 ring-border' },
};

export function Hero({
  tone,
  icon: I,
  eyebrow,
  title,
  titleId,
  children,
  actions,
  aside,
  className,
  live,
  as: As = 'section',
  label,
}: {
  tone: HeroTone;
  icon: Icon;
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  titleId?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  live?: boolean;
  as?: 'section' | 'div';
  label?: string;
}) {
  const t = HERO_TONE[tone];
  return (
    <As
      aria-labelledby={label ? undefined : titleId}
      aria-label={label}
      className={cn('rounded-[20px] p-5 sm:p-6', t.box, className)}
      role={live ? 'status' : undefined}
    >
      <div className="flex items-start gap-3.5">
        <span aria-hidden className={cn('mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full', t.icon)}>
          <I size={22} weight="bold" />
        </span>
        <div className="min-w-0 flex-1">
          {eyebrow && <p className={cn('text-label font-semibold', t.eyebrow)}>{eyebrow}</p>}
          <h2 id={titleId} className="text-[21px] font-semibold leading-tight tracking-[-0.015em] sm:text-[22px]">
            {title}
          </h2>
        </div>
      </div>
      {children && <div className="mt-3 text-body text-foreground/85">{children}</div>}
      {aside && <div className="mt-4">{aside}</div>}
      {actions && <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">{actions}</div>}
    </As>
  );
}

/** Section title used between modules (no box around the section). */
export function Eyebrow({ children, id, count, right, className }: { children: React.ReactNode; id?: string; count?: number; right?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-2 flex items-center gap-2', className)}>
      <h2 id={id} className="text-[15px] font-semibold text-foreground">
        {children}
        {count !== undefined && <span className="tabular ml-1.5 font-normal text-muted-foreground">({count})</span>}
      </h2>
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}

export function RowList({ children, className, label, quiet }: { children: React.ReactNode; className?: string; label?: string; quiet?: boolean }) {
  return (
    <ul aria-label={label} className={cn('divide-y divide-border overflow-hidden rounded-[16px]', quiet ? 'bg-surface' : 'border border-border bg-background', className)}>
      {children}
    </ul>
  );
}

export function Row({
  to,
  leading,
  title,
  meta,
  trailing,
  active,
  muted,
  ariaLabel,
}: {
  to: string;
  leading?: React.ReactNode;
  title: React.ReactNode;
  meta?: React.ReactNode;
  trailing?: React.ReactNode;
  active?: boolean;
  muted?: boolean;
  ariaLabel?: string;
}) {
  return (
    <li>
      <Link
        to={to}
        aria-current={active ? 'page' : undefined}
        aria-label={ariaLabel}
        className={cn(
          'flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-black/[0.025] focus-visible:-outline-offset-2',
          active && 'bg-primary-soft hover:bg-primary-soft shadow-[inset_3px_0_0_var(--primary)]',
        )}
      >
        {leading && <span className="shrink-0">{leading}</span>}
        <span className="min-w-0 flex-1">
          <span className={cn('block font-semibold leading-snug', muted && 'font-medium')}>{title}</span>
          {meta && <span className="mt-0.5 block text-label text-muted-foreground">{meta}</span>}
        </span>
        {trailing}
        <CaretRight size={18} className="shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export function RowIcon({ icon: I, tone = 'neutral' }: { icon: Icon; tone?: 'neutral' | 'primary' | 'warning' | 'success' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-full',
        tone === 'primary' && 'bg-primary-soft text-primary',
        tone === 'warning' && 'bg-warning-soft text-warning',
        tone === 'success' && 'bg-success-soft text-success',
        tone === 'neutral' && 'bg-surface text-muted-foreground',
      )}
    >
      <I size={19} weight="bold" />
    </span>
  );
}

/** Grouped disclosures: one rounded container, dividers between items. */
export function DisclosureGroup({ children, label, className }: { children: React.ReactNode; label?: string; className?: string }) {
  return (
    <div role={label ? 'group' : undefined} aria-label={label} className={cn('divide-y divide-border overflow-hidden rounded-[16px] border border-border bg-background', className)}>
      {children}
    </div>
  );
}

export function Disclosure({
  icon: I,
  title,
  meta,
  defaultOpen,
  children,
  id,
}: {
  icon: Icon;
  title: string;
  meta?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <details id={id} open={defaultOpen} className="group/d">
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-black/[0.02] focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
        <I size={21} className="shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug">{title}</span>
          {meta && <span className="block text-label text-muted-foreground">{meta}</span>}
        </span>
        <CaretDown size={18} className="shrink-0 text-muted-foreground transition-transform group-open/d:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-5 pt-1">{children}</div>
    </details>
  );
}

export function Segmented({ items, label }: { items: { to: string; label: string; count?: number; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="inline-flex rounded-full bg-surface p-1">
      {items.map((it) => (
        <Link
          key={it.to}
          to={it.to}
          replace
          aria-current={it.active ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold text-muted-foreground transition-colors',
            it.active ? 'bg-background text-foreground shadow-card ring-1 ring-border' : 'hover:text-foreground',
          )}
        >
          {it.label}
          {it.count !== undefined && <span className="tabular font-normal text-muted-foreground">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Compact progress. Collapsed: done count + current + next. Expanded: all stages with times. */
export function StageList({
  stages,
  format,
  collapsible = true,
  renderDetail,
}: {
  stages: JourneyStage[];
  format: (iso: string) => string;
  collapsible?: boolean;
  /** Expandable read-only detail (e.g. proof summary) under a stage. */
  renderDetail?: (stage: JourneyStage) => React.ReactNode;
}) {
  const [all, setAll] = React.useState(!collapsible);
  const currentIdx = Math.max(
    0,
    stages.findIndex((s) => s.state === 'current' || s.state === 'waiting' || s.state === 'blocked'),
  );
  const doneCount = stages.filter((s) => s.state === 'done').length;
  const visible = all ? stages : stages.slice(currentIdx, currentIdx + 2);
  const hiddenDone = all ? 0 : stages.slice(0, currentIdx).length;
  return (
    <div>
      {!all && hiddenDone > 0 && (
        <p className="mb-2 flex items-center gap-2 text-label font-medium text-success">
          <Check size={16} weight="bold" aria-hidden /> {doneCount} of {stages.length} steps done
        </p>
      )}
      <ol className="relative" aria-label="Job progress">
        {visible.map((s, i) => {
          const last = i === visible.length - 1;
          return (
            <li key={s.id} className="relative flex gap-3 pb-3.5 last:pb-0">
              {!last && <span aria-hidden className={cn('absolute left-[11px] top-6 h-[calc(100%-16px)] w-0.5', s.state === 'done' ? 'bg-success/60' : 'bg-border')} />}
              <span
                aria-hidden
                className={cn(
                  'relative z-10 mt-px inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                  s.state === 'done' && 'bg-success text-white',
                  s.state === 'current' && 'bg-primary text-primary-foreground',
                  s.state === 'waiting' && 'bg-surface text-muted-foreground ring-1 ring-[var(--border-strong)]',
                  s.state === 'todo' && 'bg-background ring-1 ring-[var(--border-strong)]',
                  s.state === 'blocked' && 'bg-warning-soft text-warning ring-1 ring-warning/50',
                )}
              >
                {s.state === 'done' ? (
                  <Check size={13} weight="bold" />
                ) : s.state === 'current' ? (
                  <Circle size={8} weight="fill" />
                ) : s.state === 'waiting' ? (
                  <HourglassMedium size={13} weight="bold" />
                ) : s.state === 'blocked' ? (
                  <Pause size={12} weight="bold" />
                ) : null}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn('leading-snug', s.state === 'current' ? 'font-semibold' : s.state === 'todo' ? 'text-muted-foreground' : 'font-medium')}>
                  {s.label}
                  <span className="sr-only">
                    {s.state === 'done'
                      ? ', done'
                      : s.state === 'current'
                        ? ', your step now'
                        : s.state === 'waiting'
                          ? ', waiting for Arth'
                          : s.state === 'blocked'
                            ? ', on hold until Arth replies'
                            : ', later'}
                  </span>
                </p>
                {s.state === 'done' && s.at && <p className="text-label text-muted-foreground">{format(s.at)}</p>}
                {s.state === 'current' && <p className="text-label font-medium text-primary">{s.note ?? 'Your step now'}</p>}
                {s.state === 'waiting' && <p className="text-label text-muted-foreground">Arth's turn</p>}
                {s.state === 'blocked' && <p className="text-label font-medium text-warning">On hold: waiting for Arth's decision</p>}
                {s.state === 'done' && renderDetail && s.proofStepId && (
                  <details className="group/p mt-1">
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-[14px] font-semibold text-primary [&::-webkit-details-marker]:hidden">
                      View proof <CaretDown size={14} className="transition-transform group-open/p:rotate-180" aria-hidden />
                    </summary>
                    <div className="pb-1 pt-1">{renderDetail(s)}</div>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {collapsible && (
        <button type="button" onClick={() => setAll((a) => !a)} aria-expanded={all} className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-primary">
          {all ? 'Show less' : `See all ${stages.length} steps`}
          <CaretDown size={16} className={cn('transition-transform', all && 'rotate-180')} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function Facts({ items, className }: { items: { label: string; value: React.ReactNode; emphasis?: boolean; tone?: 'warning' }[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-border bg-border', className)}>
      {items.map((f) => (
        <div key={f.label} className={cn('bg-background px-4 py-3', f.emphasis && 'col-span-2')}>
          <dt className="text-label text-muted-foreground">{f.label}</dt>
          <dd className={cn('mt-0.5 font-semibold leading-snug', f.emphasis && 'tabular text-[26px] tracking-[-0.02em]', f.tone === 'warning' && 'text-warning')}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Plain list of label/value pairs inside a disclosure (no extra box). */
export function InfoList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="space-y-3">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-label text-muted-foreground">{i.label}</dt>
          <dd className="break-words font-medium">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
