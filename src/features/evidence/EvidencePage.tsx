import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowArcLeft,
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
import { flaggedPages, pagesLabel } from '@/domain/selectors';
import type { EvidenceFileMeta, EvidenceSubmission } from '@/domain/types';
import { formatBytes, formatDayTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { clearDraft, getDraft, registerFile, revokeFile, setDraft } from '@/mock/previews';
import { Button } from '@/components/ui/button';
import { CommandErrorNotice, DetailHeader, FakeDocThumb, Notice, PhotoThumb } from '@/components/patterns';
import { Hero } from '@/components/layout';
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

/** Pages carried over from the reviewed version keep a recognisable id, so "kept" survives draft restore. */
const keptId = (orig: EvidenceFileMeta) => `${orig.id}~kept`;
const keepAll = (v: EvidenceSubmission) => v.files.map((f) => ({ ...f, id: keptId(f), label: undefined }));

const iconBtn = 'inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface disabled:opacity-30';

export function EvidencePage() {
  const job = useOwnJob();
  const api = useApi();
  const navigate = useNavigate();
  const clock = useWorld((w) => w.clock);
  const draftKey = job ? `${job.id}:v${job.evidenceVersions.length + 1}` : '';
  const rework = job?.status === 'changes_requested' ? job.evidenceVersions.at(-1) : undefined;
  const [files, setFilesState] = React.useState<EvidenceFileMeta[]>(() => {
    const d = draftKey ? getDraft(draftKey) : [];
    return d.length || !rework ? d : keepAll(rework);
  });
  const [ack, setAck] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);
  const cameraRef = React.useRef<HTMLInputElement>(null);
  const galleryRef = React.useRef<HTMLInputElement>(null);
  const replaceRef = React.useRef<HTMLInputElement>(null);
  const replaceCameraRef = React.useRef<HTMLInputElement>(null);
  const replaceTarget = React.useRef<number | null>(null);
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
  const flagged = rework ? flaggedPages(job) : [];
  const which = rework ? pagesLabel(flagged, rework.files.length) : '';
  const header = (
    <DetailHeader
      title={rework ? `Retake ${which}` : 'Add photos'}
      eyebrow={
        <span className="tabular">
          {job.ref} · {job.serviceLabel}
        </span>
      }
      backTo={back}
      backLabel="Back to job"
    />
  );

  if (!packet || ['cancelled', 'reassigned'].includes(job.status)) return <JobNotFound />;
  if (job.status === 'evidence_submitted' || job.status === 'under_ops_review') {
    return (
      <div>
        {header}
        <Hero
          tone="waiting"
          icon={ClockCountdown}
          title="Submitted to Arth"
          live
          actions={
            <Button asChild variant="secondary">
              <Link to={back}>Back to job</Link>
            </Button>
          }
        >
          Nothing to do now. We'll tell you if anything needs fixing.
        </Hero>
      </div>
    );
  }
  const collected = job.steps.find((s) => s.id === 'collect_document')?.doneAt;
  const allowed = job.status === 'changes_requested' || (job.status === 'in_progress' && collected);
  if (!allowed) {
    return (
      <div>
        {header}
        <Notice
          tone="neutral"
          icon={WarningCircle}
          title="Not ready for photos yet"
          action={
            <Button asChild variant="secondary">
              <Link to={back}>Back to job</Link>
            </Button>
          }
        >
          {['qc_approved', 'physical_handover_pending', 'handed_to_arth', 'awaiting_arth_closeout', 'completed'].includes(job.status)
            ? 'Arth already approved the photos for this job.'
            : 'First start work, visit the office and mark the document as collected.'}
        </Notice>
      </div>
    );
  }

  const rejections = job.evidenceVersions.filter((v) => v.review?.decision === 'rejected_with_reason');
  const expected = packet.expectedPages;
  const isKept = (i: number) => !!rework && files[i]?.id === keptId(rework.files[i] ?? ({ id: '' } as EvidenceFileMeta));
  const stillToRetake = rework ? flagged.filter((n) => isKept(n - 1)) : [];

  function check(f: File) {
    const e = validateEvidenceFile({ name: f.name, type: f.type, sizeBytes: f.size });
    setFileError(e);
    return !e;
  }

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

  function putAt(i: number, f: EvidenceFileMeta) {
    const old = files[i];
    if (old && !isKept(i)) revokeFile(old.id);
    const next = [...files];
    next[i] = f;
    setFiles(next);
  }

  function replaceWith(list: FileList | null) {
    const i = replaceTarget.current;
    if (i === null || !list?.[0] || !check(list[0])) return;
    putAt(i, registerFile(list[0]));
  }

  function undo(i: number) {
    if (!rework) return;
    revokeFile(files[i].id);
    putAt(i, { ...rework.files[i], id: keptId(rework.files[i]), label: undefined });
  }

  function pick(i: number, camera: boolean) {
    replaceTarget.current = i;
    (camera ? replaceCameraRef : replaceRef).current?.click();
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

  async function send() {
    if (stillToRetake.length) return setFormError(`Retake ${pagesLabel(stillToRetake, rework!.files.length)} before sending.`);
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

  const hiddenInputs = (
    <>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take photo with camera" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Choose photos from gallery" data-testid="gallery-input" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      <input ref={replaceRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Replace photo" data-testid="replace-input" onChange={(e) => { replaceWith(e.target.files); e.target.value = ''; }} />
      <input ref={replaceCameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Retake photo with camera" onChange={(e) => { replaceWith(e.target.files); e.target.value = ''; }} />
    </>
  );

  const fileErrorNotice = fileError && (
    <Notice tone="danger" icon={WarningCircle} title="Photo not added" className="mt-4" live="assertive">
      {fileError}
    </Notice>
  );

  const sendBlock = (
    <section className="mt-6 rounded-[16px] bg-surface p-4 sm:p-5" aria-label="Send to Arth">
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
      <Button size="lg" block className="mt-4" onClick={send} loading={submit.pending} loadingText="Sending photos…">
        {rework ? 'Send again' : 'Send for review'}
      </Button>
      <p className="mt-2 text-center text-label text-muted-foreground">Arth checks the photos. Sending does not finish the job.</p>
      <p className="mt-3 flex items-start justify-center gap-2 text-center text-label text-muted-foreground">
        <LockSimple size={16} className="mt-0.5 shrink-0" aria-hidden />
        Prototype: photos stay in this browser tab and are never uploaded.
      </p>
    </section>
  );

  // ---------------- Rework: targeted retake, other pages kept ----------------
  if (rework) {
    return (
      <div className="pb-6">
        {header}
        <Notice tone="warning" icon={WarningCircle} title={`Arth asked you to retake ${which}`} live="polite">
          <p className="text-[17px] font-medium">“{rework.review?.reason}”</p>
          <p className="mt-1 text-label text-muted-foreground">
            {rework.review?.reviewer} · {rework.review && formatDayTime(rework.review.reviewedAt, clock)} · on version {rework.version}
          </p>
        </Notice>

        <h2 className="mb-1 mt-6 text-[17px] font-semibold">Your pages</h2>
        <p className="mb-3 text-body text-muted-foreground">
          {flagged.length < rework.files.length ? 'Pages marked "Kept" are sent again as they are. Replace only what Arth asked for.' : 'Take a new photo of every page.'}
        </p>
        <ol className="space-y-3" aria-label="Pages to send">
          {files.map((f, i) => {
            const n = i + 1;
            const kept = isKept(i);
            const isFlagged = flagged.includes(n);
            const needs = isFlagged && kept;
            return (
              <li key={`${n}-${f.id}`} className={cn('rounded-[16px] border p-3 sm:p-4', needs ? 'border-warning/40 bg-warning-soft' : 'border-border bg-background')}>
                <div className="flex items-start gap-3">
                  <PhotoThumb file={{ ...f, label: undefined }} blurry={needs} className={cn('h-[96px] w-[72px] shrink-0', needs && 'opacity-80')} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-semibold">Page {n}</p>
                    {needs ? (
                      <p className="flex items-center gap-1.5 font-medium text-warning">
                        <WarningCircle size={16} weight="fill" aria-hidden /> Arth asked for a new photo
                      </p>
                    ) : kept ? (
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <CheckCircle size={16} weight="fill" className="text-success" aria-hidden /> Kept from version {rework.version}
                      </p>
                    ) : (
                      <p className="flex items-center gap-1.5 font-medium text-success">
                        <CheckCircle size={16} weight="fill" aria-hidden /> New photo added
                      </p>
                    )}
                    {!needs && (
                      <div className="mt-1 flex flex-wrap gap-x-4">
                        <Button variant="link" size="sm" onClick={() => pick(i, false)} aria-label={`Replace page ${n}`}>
                          <ArrowsClockwise size={16} aria-hidden /> Replace
                        </Button>
                        {!kept && (
                          <Button variant="link" size="sm" className="text-muted-foreground" onClick={() => undo(i)} aria-label={`Undo new photo for page ${n}`}>
                            <ArrowArcLeft size={16} aria-hidden /> Undo
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {needs && (
                  <div className="mt-3 grid grid-cols-1 gap-2 xs:grid-cols-2">
                    <Button size="lg" onClick={() => pick(i, true)}>
                      <Camera size={20} aria-hidden /> Retake page {n}
                    </Button>
                    <Button size="lg" variant="secondary" onClick={() => pick(i, false)} aria-label={`Choose page ${n} from gallery`}>
                      <ImageIcon size={20} aria-hidden /> From gallery
                    </Button>
                    <Button variant="link" size="sm" className="xs:col-span-2" onClick={() => putAt(i, sampleFile())} aria-label={`Use a sample photo for page ${n}`}>
                      <Sparkle size={16} aria-hidden /> Use a sample photo (demo)
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {hiddenInputs}
        {fileErrorNotice}
        <p className="mt-3 text-label text-muted-foreground" aria-live="polite">
          {stillToRetake.length ? `Still to retake: ${pagesLabel(stillToRetake, rework.files.length)}` : 'All requested pages replaced.'}
        </p>

        {rejections.length > 1 && (
          <details className="mt-4">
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
        {sendBlock}
      </div>
    );
  }

  // ---------------- First submission ----------------
  return (
    <div className="pb-6">
      {header}
      <section aria-labelledby="how-h" className="rounded-[16px] bg-surface p-4 sm:p-5">
        <h2 id="how-h" className="text-[17px] font-semibold">
          One clear photo per page
        </h2>
        <p className="mt-1 text-body text-muted-foreground">
          {packet.whatToCollect}. {expected} {expected === 1 ? 'page' : 'pages'}.
        </p>
        <div className="mt-3 flex gap-4">
          <FakeDocThumb label="Good example" className="h-[96px] w-[72px] shrink-0" />
          <ul className="space-y-1.5 text-body">
            {['All corners inside the photo', 'Text readable, no blur or glare', 'Right document, with office stamp'].map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle size={18} className="mt-0.5 shrink-0 text-success" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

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
      {hiddenInputs}
      {fileErrorNotice}

      {files.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-label font-semibold text-muted-foreground" aria-live="polite">
            {files.length} of {expected} {expected === 1 ? 'page' : 'pages'} added
          </p>
          <ol className="divide-y divide-border rounded-[16px] border border-border" aria-label="Photos to send">
            {files.map((f, i) => (
              <li key={f.id} className="flex items-center gap-3 p-2.5">
                <PhotoThumb file={{ ...f, label: undefined }} className="h-[72px] w-[54px] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Page {i + 1}</p>
                  <p className="truncate text-label text-muted-foreground">
                    {f.source === 'sample' ? 'Sample photo' : f.name} · {formatBytes(f.sizeBytes)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end">
                  <button type="button" className={iconBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} up`}>
                    <ArrowUp size={18} />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => move(i, 1)} disabled={i === files.length - 1} aria-label={`Move page ${i + 1} down`}>
                    <ArrowDown size={18} />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => pick(i, false)} aria-label={`Replace page ${i + 1}`}>
                    <ArrowsClockwise size={18} />
                  </button>
                  <button type="button" className={cn(iconBtn, 'text-destructive hover:bg-destructive-soft')} onClick={() => remove(f.id)} aria-label={`Remove page ${i + 1}`}>
                    <Trash size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {sendBlock}
    </div>
  );
}
