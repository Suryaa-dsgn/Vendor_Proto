import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Mobile: list OR detail (detail replaces list when a child route is active).
 * Desktop (>=1024px): list column + detail panel; detail content capped at ~640px.
 */
export function SplitView({ list, detail, hasDetail }: { list: React.ReactNode; detail: React.ReactNode; hasDetail: boolean }) {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)] lg:gap-10">
      <section data-testid="list-pane" className={cn('min-w-0', hasDetail && 'hidden lg:block')}>{list}</section>
      <section data-testid="detail-pane" className={cn('min-w-0', !hasDetail && 'hidden lg:block')}>
        <div className="max-w-[640px] animate-fade-up">{detail}</div>
      </section>
    </div>
  );
}

export function DetailPlaceholder({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-card border border-dashed border-border bg-surface/60 p-10 text-center">
      <div className="mb-3 text-muted-foreground">{icon}</div>
      <p className="text-[17px] font-semibold">{title}</p>
      <p className="mt-1 max-w-xs text-body text-muted-foreground">{body}</p>
    </div>
  );
}

export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-end gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] lg:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1 text-body text-muted-foreground">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}
