import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Buildings, Camera, Check, Package, SealCheck, Trash, Truck, WarningCircle } from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { validateEvidenceFile } from '@/domain/evidence';
import type { EvidenceFileMeta, VendorJob } from '@/domain/types';
import { formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { registerFile, revokeFile } from '@/mock/previews';
import { Button } from '@/components/ui/button';
import { Card, Input, Label } from '@/components/ui/primitives';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { CommandErrorNotice, DetailHeader, Notice, PhotoThumb } from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { JobNotFound, useOwnJob } from '../jobs/JobDetailPage';

/** 4 visible custody stages; each is labelled with who confirmed it. */
function CustodyTracker({ job, clock }: { job: VendorJob; clock: string }) {
  const h = job.handover;
  const stages = [
    { label: 'Photos approved by Arth', at: job.evidenceVersions.at(-1)?.review?.reviewedAt, who: 'Arth' },
    { label: 'Originals packed', at: h?.packedAt, who: 'You' },
    {
      label: h?.method === 'dropoff' ? 'Dropped at Arth office' : h?.method === 'courier' ? 'Courier collected' : 'Sent to Arth',
      at: h?.reportedAt,
      who: 'You reported',
    },
    { label: 'Received by Arth', at: h?.receivedAt, who: 'Arth confirmed' },
  ];
  const current = stages.findIndex((s) => !s.at);
  return (
    <ol className="space-y-0" aria-label="Handover progress">
      {stages.map((s, i) => {
        const done = !!s.at;
        return (
          <li key={s.label} className="relative flex gap-3 pb-4 last:pb-0">
            {i < stages.length - 1 && <span aria-hidden className={cn('absolute left-[13px] top-7 h-[calc(100%-20px)] w-0.5', done ? 'bg-success' : 'bg-border')} />}
            <span
              aria-hidden
              className={cn(
                'relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                done ? 'border-success bg-success text-white' : i === current ? 'border-primary bg-primary-soft' : 'border-border bg-background',
              )}
            >
              {done && <Check size={14} weight="bold" />}
            </span>
            <div>
              <p className={cn('font-semibold', !done && i !== current && 'text-muted-foreground')}>
                {s.label}
                <span className="sr-only">{done ? ', done' : i === current ? ', waiting' : ', not yet'}</span>
              </p>
              <p className="text-label text-muted-foreground">{done ? `${s.who} · ${formatDayTime(s.at!, clock)}` : i === current ? (i === 3 ? 'Waiting for Arth to confirm' : 'Next step') : ''}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function HandoverPage() {
  const job = useOwnJob();
  const api = useApi();
  const clock = useWorld((w) => w.clock);
  const pack = useCommand(api.markPacked);
  const report = useCommand(api.reportPhysicalHandover);
  const [packedChecked, setPackedChecked] = React.useState(false);
  const [method, setMethod] = React.useState<'courier' | 'dropoff'>('courier');
  const [courierRef, setCourierRef] = React.useState('');
  const [receipt, setReceipt] = React.useState<EvidenceFileMeta | undefined>();
  const [photoError, setPhotoError] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const photoRef = React.useRef<HTMLInputElement>(null);

  if (!job || !job.approvedInstructionPacket) return <JobNotFound />;
  const packet = job.approvedInstructionPacket;
  const back = `/work/${job.id}`;
  const header = <DetailHeader title="Hand over documents" eyebrow={`${job.ref} · ${job.serviceLabel}`} backTo={back} backLabel="Back to job" />;

  if (!packet.requiresPhysicalHandover) {
    return (
      <div>
        {header}
        <Notice>No originals to hand over for this service.</Notice>
      </div>
    );
  }
  const reached = ['qc_approved', 'physical_handover_pending', 'handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status);
  if (!reached) {
    return (
      <div>
        {header}
        <Notice icon={WarningCircle} title="Not yet" action={<Button asChild variant="secondary"><Link to={back}>Back to job</Link></Button>}>
          Handover opens after Arth approves your document photos. Keep the originals safe until then.
        </Notice>
      </div>
    );
  }

  async function doPack() {
    const r = await pack.run(job!.id);
    if (r.ok) toast.success('Marked as packed');
  }
  async function doReport() {
    const r = await report.run(job!.id, { method, courierRef: method === 'courier' ? courierRef : undefined, receiptPhoto: receipt });
    if (r.ok) {
      setConfirmOpen(false);
      toast.success('Handover reported', { description: 'Waiting for Arth to confirm it received the documents.' });
    }
  }

  return (
    <div>
      {header}

      {job.status === 'qc_approved' && (
        <Notice tone="success" icon={SealCheck} title="Arth approved your document photos" live="polite">
          Next: hand over the original documents.
        </Notice>
      )}
      {job.status === 'handed_to_arth' && (
        <Notice tone="primary" icon={Truck} title="Handover reported. Awaiting Arth confirmation." live="polite">
          The job finishes only after Arth confirms it received the originals. Keep any courier receipt until then.
        </Notice>
      )}
      {job.status === 'awaiting_arth_closeout' && (
        <Notice tone="success" icon={SealCheck} title="Received by Arth" live="polite">
          Arth has the originals and is doing final checks. You'll see Work completed when it's closed.
        </Notice>
      )}
      {job.status === 'completed' && (
        <Notice tone="success" icon={SealCheck} title="Work completed">
          Thank you. Nothing else to do.
        </Notice>
      )}

      <Card className="mt-4">
        <h2 className="mb-3 text-[16px] font-semibold">Progress</h2>
        <CustodyTracker job={job} clock={clock} />
      </Card>

      <Card className="mt-4">
        <h2 className="mb-2 flex items-center gap-2 text-[16px] font-semibold">
          <Package size={20} aria-hidden /> How to hand over
        </h2>
        <p className="text-body">{packet.handoverInstructions}</p>
        <p className="mt-2 text-label text-muted-foreground">Hand originals only to Arth or its courier partner. Never to anyone else.</p>
      </Card>

      {job.status === 'qc_approved' && (
        <Card className="mt-4">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={packedChecked} onChange={(e) => setPackedChecked(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--primary)]" />
            <span className="text-body">I have packed all original pages in the Arth envelope.</span>
          </label>
          <CommandErrorNotice state={pack.state} onRetry={doPack} className="mt-4" />
          <Button size="lg" block className="mt-4" disabled={!packedChecked} onClick={doPack} loading={pack.pending}>
            I have packed the documents
          </Button>
        </Card>
      )}

      {job.status === 'physical_handover_pending' && (
        <Card className="mt-4">
          <fieldset>
            <legend className="mb-3 text-[16px] font-semibold">How did you send them?</legend>
            <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
              {(
                [
                  { id: 'courier', label: 'Courier collected', icon: Truck },
                  { id: 'dropoff', label: 'Dropped at Arth office', icon: Buildings },
                ] as const
              ).map((m) => (
                <label
                  key={m.id}
                  className={cn(
                    'flex min-h-14 cursor-pointer items-center gap-3 rounded-btn border px-4 text-[15px] font-medium',
                    method === m.id ? 'border-primary bg-primary-soft text-primary' : 'border-[var(--border-strong)] hover:bg-surface',
                  )}
                >
                  <input type="radio" name="method" className="sr-only" checked={method === m.id} onChange={() => setMethod(m.id)} />
                  <m.icon size={22} aria-hidden /> {m.label}
                </label>
              ))}
            </div>
          </fieldset>
          {method === 'courier' && (
            <div className="mt-4">
              <Label htmlFor="courier">Courier tracking number (optional)</Label>
              <Input id="courier" value={courierRef} onChange={(e) => setCourierRef(e.target.value)} placeholder="e.g. DC-12345" autoComplete="off" />
            </div>
          )}
          <div className="mt-4">
            {receipt ? (
              <div className="flex items-center gap-3 rounded-[12px] border border-border p-2">
                <PhotoThumb file={receipt} className="h-[64px] w-[48px]" />
                <span className="min-w-0 flex-1 truncate text-body">{receipt.name}</span>
                <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-destructive hover:bg-destructive-soft" aria-label="Remove receipt photo" onClick={() => { revokeFile(receipt.id); setReceipt(undefined); }}>
                  <Trash size={18} />
                </button>
              </div>
            ) : (
              <Button variant="secondary" onClick={() => photoRef.current?.click()}>
                <Camera size={18} aria-hidden /> Add receipt photo (optional)
              </Button>
            )}
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-label="Add receipt photo"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                const err = validateEvidenceFile({ name: f.name, type: f.type, sizeBytes: f.size });
                setPhotoError(err);
                if (!err) setReceipt(registerFile(f));
              }}
            />
            {photoError && (
              <Notice tone="danger" icon={WarningCircle} className="mt-3" live="assertive">
                {photoError}
              </Notice>
            )}
          </div>
          <Button size="lg" block className="mt-5" onClick={() => setConfirmOpen(true)}>
            Report handover
          </Button>
        </Card>
      )}

      <Sheet open={confirmOpen} onOpenChange={setConfirmOpen}>
        <SheetContent
          title="Report handover?"
          description={
            method === 'courier'
              ? 'Confirm the courier has collected the originals. Arth will confirm when it receives them.'
              : 'Confirm you handed the originals to the Arth front desk. Arth will confirm receipt.'
          }
        >
          <p className="text-body text-muted-foreground">Only report this after the documents have left your hands.</p>
          <CommandErrorNotice state={report.state} onRetry={doReport} className="mt-4" />
          <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
            <Button size="lg" className="flex-1" onClick={doReport} loading={report.pending}>
              Yes, report handover
            </Button>
            <Button size="lg" variant="secondary" className="flex-1" onClick={() => setConfirmOpen(false)}>
              Not yet
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
