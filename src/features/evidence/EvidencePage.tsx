import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  ArrowsClockwise,
  Camera,
  CheckCircle,
  ClockCountdown,
  Image as ImageIcon,
  LockSimple,
  Sparkle,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { useApi, useWorld } from '@/app/store-context';
import { validateEvidenceFile, validateEvidenceSet } from '@/domain/evidence';
import type { EvidenceFileMeta } from '@/domain/types';
import { formatBytes, formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { clearDraft, getDraft, registerFile, revokeFile, setDraft } from '@/mock/previews';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { CommandErrorNotice, DetailHeader, FakeDocThumb, Notice, PhotoThumb } from '@/components/patterns';
import { useCommand } from '@/components/use-command';
import { JobNotFound, useOwnJob } from '../jobs/JobDetailPage';

let sampleSeq = 0;
const sampleFile = (): EvidenceFileMeta => ({
  id: `sample-local-${++sampleSeq}-${Date.now().toString(36)}`,
  name: `sample-page-${sampleSeq}.jpg`,
  type: 'image/jpeg',
  sizeBytes: 1_250_000,
  source: 'sample',
});

export function EvidencePage() {
  const job = useOwnJob();
  const api = useApi();
  const navigate = useNavigate();
  const clock = useWorld((w) => w.clock);
  const draftKey = job ? `${job.id}:v${job.evidenceVersions.length + 1}` : '';
  const [files, setFilesState] = React.useState<EvidenceFileMeta[]>(() => (draftKey ? getDraft(draftKey) : []));
  const [ack, setAck] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const cameraRef = React.useRef<HTMLInputElement>(null);
  const galleryRef = React.useRef<HTMLInputElement>(null);
  const replaceRef = React.useRef<HTMLInputElement>(null);
  const replaceTarget = React.useRef<string | null>(null);
  const submit = useCommand(api.submitEvidence);

  const setFiles = React.useCallback(
    (next: EvidenceFileMeta[]) => {
      setFilesState(next);
      if (draftKey) setDraft(draftKey, next);
      setFormError(null);
    },
    [draftKey],
  );

  if (!job) return <JobNotFound />;
  const packet = job.approvedInstructionPacket;
  const back = `/work/${job.id}`;
  const header = <DetailHeader title={job.status === 'changes_requested' ? 'Fix your photos' : 'Add photos'} eyebrow={`${job.ref} · ${job.serviceLabel}`} backTo={back} backLabel="Back to job" />;

  if (!packet || ['cancelled', 'reassigned'].includes(job.status)) return <JobNotFound />;
  if (job.status === 'evidence_submitted' || job.status === 'under_ops_review') {
    return (
      <div>
        {header}
        <Notice tone="primary" icon={ClockCountdown} title="Sent to Arth for review" live="polite" action={<Button asChild variant="secondary"><Link to={back}>Back to job</Link></Button>}>
          You can track the result on the job page. We'll tell you if anything needs fixing.
        </Notice>
      </div>
    );
  }
  const collected = job.steps.find((s) => s.id === 'collect_document')?.doneAt;
  const allowed = job.status === 'changes_requested' || (job.status === 'in_progress' && collected);
  if (!allowed) {
    return (
      <div>
        {header}
        <Notice tone="neutral" icon={WarningCircle} title="Not ready for photos yet" action={<Button asChild variant="secondary"><Link to={back}>Back to job</Link></Button>}>
          {['qc_approved', 'physical_handover_pending', 'handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status)
            ? 'Arth already approved the photos for this job.'
            : 'First start work, visit the office and mark the document as collected.'}
        </Notice>
      </div>
    );
  }

  const latest = job.evidenceVersions.at(-1);
  const rejections = job.evidenceVersions.filter((v) => v.review?.decision === 'rejected_with_reason');
  const expected = packet.expectedPages;

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const next = [...files];
    let err: string | null = null;
    for (const f of Array.from(list)) {
      const e = validateEvidenceFile({ name: f.name, type: f.type, sizeBytes: f.size });
      if (e) {
        err = e;
        continue;
      }
      next.push(registerFile(f));
    }
    setFileError(err);
    setFiles(next);
  }

  function replaceWith(list: FileList | null) {
    const id = replaceTarget.current;
    if (!id || !list?.[0]) return;
    const f = list[0];
    const e = validateEvidenceFile({ name: f.name, type: f.type, sizeBytes: f.size });
    if (e) return setFileError(e);
    revokeFile(id);
    setFileError(null);
    setFiles(files.map((x) => (x.id === id ? registerFile(f) : x)));
  }

  function remove(id: string) {
    revokeFile(id);
    setFiles(files.filter((f) => f.id !== id));
  }

  function move(i: number, dir: -1 | 1) {
    const next = [...files];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setFiles(next);
  }

  function reusePrevious() {
    if (!latest) return;
    // Previous versions are read-only; we copy references so only the bad page needs replacing.
    setFiles(latest.files.map((f, i) => ({ ...f, id: `${f.id}-reuse-${Date.now().toString(36)}-${i}`, label: undefined })));
  }

  async function send() {
    const labelled = files.map((f, i) => ({ ...f, label: `Page ${i + 1}` }));
    const err = validateEvidenceSet(labelled, expected);
    if (err) return setFormError(err);
    if (!ack) return setFormError('Please confirm you checked the photos.');
    const r = await submit.run(job!.id, labelled, ack);
    if (r.ok) {
      clearDraft(draftKey);
      toast.success('Sent to Arth for review', { description: 'You can track the result on the job page.' });
      navigate(back);
    }
  }

  return (
    <div className="pb-6">
      {header}

      {job.status === 'changes_requested' && latest?.review && (
        <Notice tone="warning" icon={WarningCircle} title="Changes requested" live="polite">
          <p className="text-[16px] font-medium">“{latest.review.reason}”</p>
          <p className="mt-1 text-label text-muted-foreground">
            {latest.review.reviewer} · {formatDayTime(latest.review.reviewedAt, clock)} · on version {latest.version}
          </p>
        </Notice>
      )}

      {job.status === 'changes_requested' && latest && (
        <Card className="mt-4">
          <h2 className="mb-2 text-[16px] font-semibold">Your previous photos (version {latest.version})</h2>
          <div className="flex flex-wrap gap-2">
            {latest.files.map((f, idx) => (
              <PhotoThumb
                key={f.id}
                file={{ ...f, label: `Page ${idx + 1}` }}
                blurry={/page 2/i.test(latest.review?.reason ?? '') && idx === 1}
                className="h-[104px] w-[78px]"
              />
            ))}
          </div>
          {files.length === 0 && (
            <Button variant="soft" className="mt-3" onClick={reusePrevious}>
              <ArrowsClockwise size={18} aria-hidden /> Start from these and replace the bad page
            </Button>
          )}
          {rejections.length > 1 && (
            <details className="mt-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-primary">Earlier review notes ({rejections.length})</summary>
              <ul className="mt-1 space-y-2">
                {rejections.map((v) => (
                  <li key={v.version} className="text-body">
                    <span className="font-medium">Version {v.version}:</span> {v.review?.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}

      <Card className="mt-4">
        <h2 className="text-[17px] font-semibold">Add clear photos of the document</h2>
        <p className="mt-1 text-body text-muted-foreground">
          {packet.whatToCollect}. One photo per page ({expected} {expected === 1 ? 'page' : 'pages'}).
        </p>
        <div className="mt-3 flex gap-4">
          <FakeDocThumb label="Good example" className="h-[96px] w-[72px] shrink-0" />
          <ul className="space-y-1.5 text-body">
            {['All pages visible, corners inside the photo', 'Text readable, no blur or glare', 'Correct document, with office stamp'].map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle size={18} className="mt-0.5 shrink-0 text-success" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-2 xs:grid-cols-2">
          <Button size="lg" onClick={() => cameraRef.current?.click()}>
            <Camera size={20} aria-hidden /> Take photo
          </Button>
          <Button size="lg" variant="secondary" onClick={() => galleryRef.current?.click()}>
            <ImageIcon size={20} aria-hidden /> Choose from gallery
          </Button>
        </div>
        <Button variant="link" className="mt-2 text-[14px]" onClick={() => setFiles([...files, sampleFile()])}>
          <Sparkle size={16} aria-hidden /> Use a sample photo (demo, for testing without a camera)
        </Button>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take photo with camera" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={galleryRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Choose photos from gallery" data-testid="gallery-input" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={replaceRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Replace photo" onChange={(e) => { replaceWith(e.target.files); e.target.value = ''; }} />

        {fileError && (
          <Notice tone="danger" icon={WarningCircle} title="Photo not added" className="mt-4" live="assertive">
            {fileError}
          </Notice>
        )}

        {files.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-label font-semibold text-muted-foreground" aria-live="polite">
              {files.length} of {expected} {expected === 1 ? 'page' : 'pages'} added
            </p>
            <ol className="space-y-2" aria-label="Photos to send">
              {files.map((f, i) => (
                <li key={f.id} className="flex items-center gap-3 rounded-[12px] border border-border p-2">
                  <PhotoThumb file={{ ...f, label: undefined }} className="h-[72px] w-[54px] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Page {i + 1}</p>
                    <p className="truncate text-label text-muted-foreground">
                      {f.source === 'sample' ? 'Sample photo' : f.name} · {formatBytes(f.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end">
                    <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface disabled:opacity-30" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} up`}>
                      <ArrowUp size={18} />
                    </button>
                    <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface disabled:opacity-30" onClick={() => move(i, 1)} disabled={i === files.length - 1} aria-label={`Move page ${i + 1} down`}>
                      <ArrowDown size={18} />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface"
                      onClick={() => {
                        replaceTarget.current = f.id;
                        replaceRef.current?.click();
                      }}
                      aria-label={`Replace page ${i + 1}`}
                    >
                      <ArrowsClockwise size={18} />
                    </button>
                    <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-full text-destructive hover:bg-destructive-soft" onClick={() => remove(f.id)} aria-label={`Remove page ${i + 1}`}>
                      <Trash size={18} />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="mt-4 flex items-start gap-2 text-label text-muted-foreground">
          <LockSimple size={16} className="mt-0.5 shrink-0" aria-hidden />
          Prototype: photos stay in this browser tab and are never uploaded. In the real app, only Arth reviewers would see them.
        </p>
      </Card>

      <Card className="mt-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--primary)]" />
          <span className="text-body">I checked the photos. All pages are clear, readable and in the right order.</span>
        </label>
        {formError && (
          <Notice tone="warning" icon={WarningCircle} className="mt-4" live="assertive">
            {formError}
          </Notice>
        )}
        <CommandErrorNotice state={submit.state} onRetry={send} className="mt-4" />
        <Button size="lg" block className={cn('mt-4')} onClick={send} loading={submit.pending} loadingText="Sending photos…">
          {job.status === 'changes_requested' ? 'Send again' : 'Send for review'}
        </Button>
        <p className="mt-2 text-center text-label text-muted-foreground">Arth checks the photos. Sending does not finish the job.</p>
      </Card>
    </div>
  );
}
