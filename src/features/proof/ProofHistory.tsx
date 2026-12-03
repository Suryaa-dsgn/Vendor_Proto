/**
 * Read-only proof records. Every version is kept; nothing is overwritten.
 * Coordinates are never shown; only a plain-language location result.
 */
import { CheckCircle, Flask, HourglassMedium, MapPin, WarningCircle } from '@phosphor-icons/react';
import { EXCEPTION_LABELS } from '@/domain/workflows';
import type { StepEvidence, StepId, VendorJob } from '@/domain/types';
import { formatDayTime } from '@/lib/format';
import { locationMessage } from '@/lib/strings';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/primitives';
import { PhotoThumb } from '@/components/patterns';

const REVIEW_LABEL: Record<StepEvidence['review']['status'], { label: string; tone: 'neutral' | 'success' | 'warning' } | null> = {
  not_required: null,
  pending: { label: 'Waiting for Arth review', tone: 'neutral' },
  approved: { label: 'Approved by Arth', tone: 'success' },
  changes_requested: { label: 'New photo requested', tone: 'warning' },
};

export function ProofSummary({ job, record, clock, compact }: { job: VendorJob; record: StepEvidence; clock: string; compact?: boolean }) {
  const loc = locationMessage(record.location.outcome, {
    place: record.location.expected?.label,
    distanceM: record.location.distanceM,
    accuracyM: record.location.reading?.accuracyM,
  });
  const review = REVIEW_LABEL[record.review.status];
  const ex = record.exceptionId ? job.stepExceptions.find((e) => e.id === record.exceptionId) : undefined;
  return (
    <div className="text-body" data-testid="proof-summary">
      <div className="flex flex-wrap items-center gap-2 text-label">
        <span className="font-semibold">Version {record.version}</span>
        <span className="text-muted-foreground">received {formatDayTime(record.receivedAt, clock)}</span>
        {review && <Badge tone={review.tone}>{review.label}</Badge>}
        {record.captureMode === 'simulation' && (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-warning">
            <Flask size={13} aria-hidden /> Simulated
          </span>
        )}
      </div>
      {record.photos.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Photos in version ${record.version}`}>
          {record.photos.map((p) => (
            <li key={p.id}>
              <PhotoThumb file={{ ...p, label: record.photos.length > 1 ? p.label : undefined }} className={cn(compact ? 'h-[72px] w-[54px]' : 'h-[96px] w-[72px]')} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-muted-foreground">No photo (approved by Arth)</p>
      )}
      <p className="mt-2 flex items-start gap-1.5">
        {loc.tone === 'ok' ? (
          <CheckCircle size={18} weight="fill" className="mt-0.5 shrink-0 text-success" aria-hidden />
        ) : loc.tone === 'warn' ? (
          <WarningCircle size={18} weight="fill" className="mt-0.5 shrink-0 text-warning" aria-hidden />
        ) : (
          <MapPin size={18} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <span>{loc.title}</span>
      </p>
      {record.photoCapturedAt && !compact && <p className="text-label text-muted-foreground">Photo taken {formatDayTime(record.photoCapturedAt, clock)}</p>}
      {ex && <p className="mt-1 text-label text-muted-foreground">Arth exception {ex.ref}: {EXCEPTION_LABELS[ex.code]}</p>}
      {record.review.remarks && <p className="mt-1">“{record.review.remarks}”</p>}
    </div>
  );
}

const STEP_ORDER: StepId[] = ['visit_office', 'collect_document', 'add_proof', 'hand_over'];

export function ProofHistory({ job, clock }: { job: VendorJob; clock: string }) {
  const steps = STEP_ORDER.map((id) => job.steps.find((s) => s.id === id)).filter((s) => s && job.stepEvidence.some((e) => e.stepId === s.id));
  const exceptions = job.stepExceptions;
  if (steps.length === 0 && exceptions.length === 0) return <p className="text-body text-muted-foreground">No proof sent yet.</p>;
  return (
    <div className="space-y-6">
      {steps.map((s) => (
        <section key={s!.id} aria-label={`Proof for ${s!.label}`}>
          <h3 className="mb-2 font-semibold">{s!.label}</h3>
          <ol className="space-y-4 border-l-2 border-border pl-3.5">
            {job.stepEvidence
              .filter((e) => e.stepId === s!.id)
              .reverse()
              .map((e) => (
                <li key={e.id}>
                  <ProofSummary job={job} record={e} clock={clock} />
                </li>
              ))}
          </ol>
        </section>
      ))}
      {exceptions.length > 0 && (
        <section aria-label="Requests to Arth">
          <h3 className="mb-2 font-semibold">Requests to Arth</h3>
          <ul className="space-y-3">
            {exceptions.map((e) => (
              <li key={e.id} className="text-body">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{EXCEPTION_LABELS[e.code]}</span>
                  <Badge tone={e.status === 'approved' ? 'success' : e.status === 'declined' ? 'warning' : 'neutral'}>
                    {e.status === 'requested' ? (
                      <>
                        <HourglassMedium size={13} aria-hidden /> Waiting for Arth
                      </>
                    ) : e.status === 'approved' ? (
                      'Approved'
                    ) : (
                      'Not approved'
                    )}
                  </Badge>
                </p>
                <p className="text-label text-muted-foreground">
                  {e.ref} · {job.steps.find((x) => x.id === e.stepId)?.label}
                </p>
                <ol className="mt-1 space-y-0.5 text-label">
                  {e.history.map((h, i) => (
                    <li key={i}>
                      <span className="text-muted-foreground">{formatDayTime(h.at, clock)} · {h.by === 'arth' ? 'Arth' : 'You'}:</span> {h.text}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
