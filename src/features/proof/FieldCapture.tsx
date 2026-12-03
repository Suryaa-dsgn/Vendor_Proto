/**
 * Full-screen, camera-only proof capture used by every field step.
 *
 *   camera  ->  (location read once, right after the last photo)  ->  review  ->  submit
 *
 * - Live camera via getUserMedia (rear camera preferred, no microphone). No gallery,
 *   file picker or drag-and-drop path exists here.
 * - The labelled simulation mode replaces camera and GPS with generated data for demos/tests.
 *   Real and simulated capture are never mixed in one submission.
 * - Camera tracks stop on close, on unmount and when the app goes to the background.
 * - Unsent photos are discarded (object URLs revoked) when the screen closes without sending.
 * - Location is verified again by the (mock) server; the result shown here is a preview only.
 */
import * as React from 'react';
import {
  ArrowCounterClockwise,
  Camera,
  CameraSlash,
  CheckCircle,
  Flask,
  Info,
  MapPin,
  MapPinLine,
  Plus,
  Prohibit,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useWorld } from '@/app/store-context';
import { DEMO_ENABLED } from '@/app/env';
import { evaluateLocation, locationAccepted } from '@/domain/verification';
import type { EvidenceFileMeta, ProofCapture, RawLocationResult, StepVerification } from '@/domain/types';
import { CameraError, grabFrame, openRearCamera, permissionState, readFreshLocation, stopStream, type CameraFailure } from '@/capture/device';
import { simulatedLocation, simulatedPhoto } from '@/capture/simulator';
import { registerCameraBlob, revokeFile } from '@/mock/previews';
import { SUBJECT_PROMPT, locationMessage, t, type StringKey } from '@/lib/strings';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CommandErrorNotice, FakeDocThumb, Notice, PhotoThumb } from '@/components/patterns';
import type { CommandState } from '@/components/use-command';

export interface CaptureSlot {
  label: string;
  /** Photo carried over from an earlier reviewed version (not retaken). */
  kept?: EvidenceFileMeta;
  keptVersion?: number;
  /** Arth asked for this one to be retaken. */
  flagged?: boolean;
}

export interface FieldCaptureProps {
  title: string;
  verification: StepVerification;
  waived?: ('photo' | 'location')[];
  slots: CaptureSlot[];
  /** Allows "Add another page" up to verification.photo.max. */
  extendable?: boolean;
  remarks?: string;
  submitLabel: string;
  confirmNote?: string;
  command?: { state: CommandState; pending: boolean };
  onSubmit: (capture: ProofCapture) => Promise<boolean> | boolean;
  onClose: () => void;
  onReportProblem?: () => void;
  revoked?: boolean;
  directions?: string[];
}

type Phase = 'explain' | 'camera' | 'review';
type Loc = { status: 'idle' } | { status: 'reading'; forAt?: string } | { status: 'done'; raw: RawLocationResult; forAt?: string };
interface SlotState extends CaptureSlot {
  photo?: EvidenceFileMeta;
}

/** Explanation is shown once per app session in real-device mode, unless both permissions are already granted. */
let explainedThisSession = false;

export function FieldCapture(props: FieldCaptureProps) {
  const { verification: v, waived = [], title, onClose, revoked } = props;
  const simulation = useWorld((w) => w.simulation);
  const clock = useWorld((w) => w.clock);
  const [mode] = React.useState<'device' | 'simulation'>(() => (DEMO_ENABLED && simulation.enabled ? 'simulation' : 'device'));
  const photoNeeded = v.photo.required;
  const locationNeeded = v.location.required;
  const [slots, setSlots] = React.useState<SlotState[]>(() => props.slots.map((s) => ({ ...s })));
  const [active, setActive] = React.useState(() => Math.max(0, props.slots.findIndex((s) => !s.kept)));
  const [phase, setPhase] = React.useState<Phase>(() => (!photoNeeded ? 'review' : mode === 'device' && !explainedThisSession ? 'explain' : 'camera'));
  const [loc, setLoc] = React.useState<Loc>({ status: 'idle' });
  const [showDirections, setShowDirections] = React.useState(false);
  const submitted = React.useRef(false);
  const slotsRef = React.useRef(slots);
  slotsRef.current = slots;

  const now = React.useCallback(() => (mode === 'simulation' ? clock : new Date().toISOString()), [mode, clock]);

  // Skip the explanation when the browser already has both permissions.
  React.useEffect(() => {
    if (phase !== 'explain') return;
    let off = false;
    Promise.all([permissionState('camera'), permissionState('geolocation')]).then(([c, g]) => {
      if (!off && c === 'granted' && (g === 'granted' || !locationNeeded)) {
        explainedThisSession = true;
        setPhase('camera');
      }
    });
    return () => {
      off = true;
    };
  }, [phase, locationNeeded]);

  // Lock page scroll behind the full-screen capture.
  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Discard unsent photos on close/unmount.
  React.useEffect(
    () => () => {
      if (submitted.current) return;
      for (const s of slotsRef.current) if (s.photo) revokeFile(s.photo.id);
    },
    [],
  );

  // Job cancelled or reassigned while capturing: drop everything that was not sent.
  React.useEffect(() => {
    if (!revoked) return;
    for (const s of slotsRef.current) if (s.photo) revokeFile(s.photo.id);
    setSlots((cur) => cur.map((s) => ({ ...s, photo: undefined })));
  }, [revoked]);

  const newPhotos = slots.filter((s) => s.photo).map((s) => s.photo!);
  const photoCapturedAt = newPhotos.reduce<string | undefined>((max, p) => (!max || (p.capturedAt ?? '') > max ? p.capturedAt : max), undefined);
  const allTaken = slots.every((s) => s.kept || s.photo);

  const readLocation = React.useCallback(
    async (forAt?: string) => {
      setLoc({ status: 'reading', forAt });
      const raw = mode === 'simulation' ? simulatedLocation(simulation, v, now()) : await readFreshLocation();
      setLoc({ status: 'done', raw, forAt });
    },
    [mode, simulation, v, now],
  );

  // A fresh reading is taken as soon as the photos are complete (close to the photo time),
  // and again whenever a photo is retaken.
  React.useEffect(() => {
    if (phase !== 'review' || !locationNeeded || revoked) return;
    if (photoNeeded && !allTaken) return;
    if (loc.status === 'idle' || (loc.status === 'done' && loc.forAt !== photoCapturedAt)) void readLocation(photoCapturedAt);
  }, [phase, locationNeeded, photoNeeded, allTaken, loc, photoCapturedAt, readLocation, revoked]);

  const check = React.useMemo(() => {
    if (!locationNeeded) return evaluateLocation(v, undefined, undefined, { waived: waived.includes('location') });
    if (loc.status !== 'done') return null;
    return evaluateLocation(v, loc.raw, photoCapturedAt, { waived: waived.includes('location') });
  }, [v, loc, photoCapturedAt, locationNeeded, waived]);

  function onShot(photo: EvidenceFileMeta) {
    const next = slots.map((s, i) => (i === active ? { ...s, photo } : s));
    setSlots(next);
    const nextEmpty = next.findIndex((s) => !s.kept && !s.photo);
    if (nextEmpty >= 0) setActive(nextEmpty);
    else setPhase('review');
  }

  function retake(i: number) {
    const s = slots[i];
    if (s.photo) revokeFile(s.photo.id);
    setSlots(slots.map((x, j) => (j === i ? { ...x, photo: undefined } : x)));
    setActive(i);
    setLoc({ status: 'idle' });
    setPhase('camera');
  }

  function remove(i: number) {
    const s = slots[i];
    if (s.photo) revokeFile(s.photo.id);
    setSlots(slots.filter((_, j) => j !== i).map((x, j) => (x.label.startsWith('Page ') ? { ...x, label: `Page ${j + 1}` } : x)));
  }

  function addPage() {
    const next = [...slots, { label: `Page ${slots.length + 1}` }];
    setSlots(next);
    setActive(next.length - 1);
    setPhase('camera');
  }

  async function submit() {
    if (!canSubmit) return;
    const capture: ProofCapture = {
      mode,
      photos: slots.map((s) => s.photo ?? s.kept).filter(Boolean) as EvidenceFileMeta[],
      photoCapturedAt,
      location: locationNeeded && loc.status === 'done' ? loc.raw : undefined,
    };
    // Marked before awaiting: a successful submission re-renders the parent (and may unmount
    // this screen) before the promise resolves, and sent photos must keep their previews.
    submitted.current = true;
    const ok = await props.onSubmit(capture);
    if (!ok) submitted.current = false;
  }

  const locReady = !locationNeeded || (check !== null && loc.status === 'done');
  const canSubmit = !revoked && (!photoNeeded || allTaken) && locReady && (!locationNeeded || locationAccepted(check!));
  const extraAllowed = props.extendable && slots.length < v.photo.max;
  const minSlots = props.slots.length;

  // ---- Render ---------------------------------------------------------------------
  const shell = (children: React.ReactNode, dark = false) => (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={cn('fixed inset-0 z-[45] flex flex-col', dark ? 'bg-[#0d1217] text-white' : 'bg-background text-foreground')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      {mode === 'simulation' && (
        <p className="flex items-center justify-center gap-1.5 bg-warning px-3 py-1 text-center text-[12px] font-semibold tracking-wide text-white" data-testid="sim-banner">
          <Flask size={14} weight="bold" aria-hidden /> {t('capture.simBanner')}
        </p>
      )}
      {children}
    </div>
  );

  const topBar = (dark: boolean, sub?: React.ReactNode) => (
    <div className={cn('flex items-center gap-2 px-2 pb-2 pt-[max(8px,env(safe-area-inset-top))]', dark ? '' : 'border-b border-border')}>
      <button
        type="button"
        autoFocus
        onClick={onClose}
        aria-label={t('capture.close')}
        className={cn('inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full', dark ? 'hover:bg-white/10' : 'hover:bg-surface')}
      >
        <X size={24} />
      </button>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[17px] font-semibold leading-tight">{title}</h2>
        {sub && <p className={cn('truncate text-[13px]', dark ? 'text-white/75' : 'text-muted-foreground')}>{sub}</p>}
      </div>
    </div>
  );

  if (revoked) {
    return shell(
      <>
        {topBar(false)}
        <div className="mx-auto w-full max-w-md flex-1 px-5 py-8">
          <Notice tone="neutral" icon={Prohibit} title={t('capture.revoked')} live="assertive">
            {t('capture.revokedBody')}
          </Notice>
          <Button block size="lg" className="mt-6" onClick={onClose}>
            Back to My work
          </Button>
        </div>
      </>,
    );
  }

  if (phase === 'explain') {
    return shell(
      <>
        {topBar(false)}
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col overflow-y-auto px-5 py-6">
          <h3 className="text-[22px] font-semibold tracking-[-0.015em]">{t('explain.title')}</h3>
          <ul className="mt-5 space-y-4 text-body">
            <li className="flex gap-3">
              <Camera size={24} className="mt-0.5 shrink-0 text-primary" aria-hidden />
              {t('explain.camera')}
            </li>
            {locationNeeded && (
              <li className="flex gap-3">
                <MapPin size={24} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                {t('explain.location')}
              </li>
            )}
          </ul>
          <div className="mt-auto pt-8">
            <Button
              block
              size="lg"
              onClick={() => {
                explainedThisSession = true;
                setPhase('camera');
              }}
            >
              {t('explain.continue')}
            </Button>
          </div>
        </div>
      </>,
    );
  }

  if (phase === 'camera') {
    const target = slots[active];
    const targets = slots.filter((s) => !s.kept).length;
    const n = slots.slice(0, active + 1).filter((s) => !s.kept).length;
    const sub = targets > 1 || target?.label.startsWith('Page') ? `${target?.label ?? ''}${targets > 1 ? ` · ${t('capture.photoOf', { n, total: targets })}` : ''}` : undefined;
    return shell(
      <>
        {topBar(true, sub)}
        <Viewfinder
          mode={mode}
          simCamera={simulation.camera}
          prompt={props.remarks && target?.flagged ? props.remarks : SUBJECT_PROMPT[v.photo.subject]}
          tips={v.photo.tips}
          label={target?.label ?? title}
          now={now}
          onShot={onShot}
          onReportProblem={props.onReportProblem}
          onClose={onClose}
          thumbs={slots.filter((s) => s.photo || s.kept).map((s) => (s.photo ?? s.kept)!)}
          onDone={newPhotos.length > 0 ? () => setPhase('review') : undefined}
        />
      </>,
      true,
    );
  }

  // ---- Review ----
  const msg = check ? locationMessage(check.outcome, { place: check.expected?.label, distanceM: check.distanceM, accuracyM: check.reading?.accuracyM }) : null;
  const pendingReasons: string[] = [];
  if (photoNeeded && !allTaken) pendingReasons.push('Take the remaining photos first.');
  if (locationNeeded && check && !locationAccepted(check)) pendingReasons.push('Your location must be confirmed before you can submit.');

  return shell(
    <>
      {topBar(false, t('capture.review'))}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-xl px-4 pb-6 pt-4 sm:px-6">
          {props.remarks && (
            <Notice tone="warning" icon={WarningCircle} title="Arth asked for a new photo" className="mb-4">
              “{props.remarks}”
            </Notice>
          )}
          {!photoNeeded ? (
            <Notice tone="primary" icon={Info} title="No photo needed for this step" className="mb-4">
              Arth approved skipping the photo here. {locationNeeded ? 'We still need to record your location.' : ''}
            </Notice>
          ) : (
            <>
              <p className="mb-2 text-[15px] font-semibold">{slots.length === 1 ? 'Your photo' : `Your photos (${slots.length})`}</p>
              <ol className="grid grid-cols-2 gap-3 xs:grid-cols-3" aria-label="Photos to send">
                {slots.map((s, i) => {
                  const f = s.photo ?? s.kept;
                  return (
                    <li key={`${i}-${f?.id ?? 'empty'}`} className="min-w-0">
                      {f ? (
                        <PhotoThumb file={{ ...f, label: undefined }} className="aspect-[3/4] w-full" />
                      ) : (
                        <div className="flex aspect-[3/4] w-full items-center justify-center rounded-[10px] border border-dashed border-warning/60 bg-warning-soft text-center text-[13px] font-medium text-warning">
                          Not taken yet
                        </div>
                      )}
                      <p className="mt-1.5 text-[14px] font-semibold">{s.label}</p>
                      <p className="text-[13px] text-muted-foreground">{s.photo ? t('capture.new') : s.kept ? t('capture.kept', { v: s.keptVersion ?? 1 }) : ''}</p>
                      <div className="mt-1 flex flex-wrap gap-x-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="-ml-2 px-2 text-primary"
                          onClick={() => retake(i)}
                          aria-label={`${s.photo ? 'Retake' : s.kept ? 'Replace' : 'Take'} ${s.label}`}
                        >
                          <ArrowCounterClockwise size={16} aria-hidden /> {s.photo ? t('capture.retake') : s.kept ? 'Replace' : 'Take'}
                        </Button>
                        {i >= minSlots && (
                          <Button variant="ghost" size="sm" className="px-2 text-destructive" onClick={() => remove(i)} aria-label={`Remove ${s.label}`}>
                            <Trash size={16} aria-hidden /> {t('capture.remove')}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {extraAllowed && (
                <Button variant="secondary" className="mt-3" onClick={addPage}>
                  <Plus size={18} aria-hidden /> {t('capture.addPage')}
                </Button>
              )}
              <p className="mt-3 text-label text-muted-foreground">Check that text is sharp and readable. If not, tap Retake.</p>
            </>
          )}

          {locationNeeded && (
            <section aria-label="Location" aria-live="polite" className="mt-6">
              {loc.status !== 'done' || !check ? (
                <p className="flex items-center gap-2 rounded-[14px] bg-surface p-3.5 text-body">
                  <MapPinLine size={22} className="animate-pulse text-muted-foreground" aria-hidden /> {t('loc.reading')}
                </p>
              ) : (
                <LocationPanel
                  check={check}
                  msg={msg!}
                  onRetry={() => void readLocation(photoCapturedAt)}
                  onRetake={photoNeeded ? () => retake(slots.findIndex((s) => s.photo) >= 0 ? slots.findIndex((s) => s.photo) : 0) : undefined}
                  onReportProblem={props.onReportProblem}
                  directions={props.directions}
                  showDirections={showDirections}
                  toggleDirections={() => setShowDirections((x) => !x)}
                />
              )}
            </section>
          )}

          {props.confirmNote && <p className="mt-5 text-body text-muted-foreground">{props.confirmNote}</p>}
        </div>
      </div>
      <div className="border-t border-border bg-background px-4 pb-[calc(12px+var(--safe-bottom))] pt-3">
        <div className="mx-auto w-full max-w-xl">
          {props.command && <CommandErrorNotice state={props.command.state} onRetry={submit} className="mb-3" />}
          {pendingReasons.length > 0 && !props.command?.pending && <p className="mb-2 text-center text-label text-muted-foreground">{pendingReasons[0]}</p>}
          <Button block size="lg" onClick={submit} disabled={!canSubmit} loading={props.command?.pending} loadingText={t('capture.sending')}>
            {props.submitLabel}
          </Button>
          <p className="mt-2 text-center text-[13px] text-muted-foreground">{t('capture.notSentYet')}</p>
        </div>
      </div>
    </>,
  );
}

function LocationPanel({
  check,
  msg,
  onRetry,
  onRetake,
  onReportProblem,
  directions,
  showDirections,
  toggleDirections,
}: {
  check: NonNullable<ReturnType<typeof evaluateLocation>>;
  msg: ReturnType<typeof locationMessage>;
  onRetry: () => void;
  onRetake?: () => void;
  onReportProblem?: () => void;
  directions?: string[];
  showDirections: boolean;
  toggleDirections: () => void;
}) {
  const ok = locationAccepted(check);
  return (
    <div className={cn('rounded-[14px] p-3.5', ok ? 'bg-success-soft' : msg.tone === 'warn' ? 'bg-warning-soft' : 'bg-surface')} data-testid="location-result" data-outcome={check.outcome}>
      <p className="flex items-start gap-2 font-semibold">
        {ok ? <CheckCircle size={22} weight="fill" className="shrink-0 text-success" aria-hidden /> : <WarningCircle size={22} weight="fill" className="shrink-0 text-warning" aria-hidden />}
        <span>{msg.title}</span>
      </p>
      {msg.body && <p className="mt-1 pl-[30px] text-body">{msg.body}</p>}
      {check.outcome === 'denied' && (
        <ul className="mt-2 space-y-1 pl-[30px] text-label text-muted-foreground">
          <li>{t('help.allowAndroid')}</li>
          <li>{t('help.allowIphone')}</li>
        </ul>
      )}
      {!ok && (
        <div className="mt-3 flex flex-col gap-2 pl-[30px] sm:flex-row sm:flex-wrap">
          {check.outcome === 'stale' && onRetake ? (
            <Button size="md" onClick={onRetake}>
              <Camera size={18} aria-hidden /> Retake photo
            </Button>
          ) : (
            <Button size="md" onClick={onRetry}>
              <ArrowCounterClockwise size={18} aria-hidden /> {t('loc.retry')}
            </Button>
          )}
          {check.outcome === 'mismatch' && directions && directions.length > 0 && (
            <Button size="md" variant="secondary" onClick={toggleDirections} aria-expanded={showDirections}>
              <MapPin size={18} aria-hidden /> Directions
            </Button>
          )}
          {onReportProblem && (
            <Button size="md" variant="secondary" onClick={onReportProblem}>
              Report a problem
            </Button>
          )}
        </div>
      )}
      {showDirections && directions && (
        <ol className="mt-3 list-decimal space-y-1 pl-[48px] text-body">
          {directions.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ol>
      )}
      {check.reading && !check.readingRedacted && (
        <details className="mt-2 pl-[30px] text-[13px] text-muted-foreground">
          <summary className="cursor-pointer py-1">{t('loc.details')}</summary>
          <p>
            Accuracy ±{check.reading.accuracyM} m{check.distanceM !== undefined ? ` · ${check.distanceM} m from the expected point (allowed ${check.expected?.toleranceM} m)` : ''}
          </p>
        </details>
      )}
    </div>
  );
}

// ---- Viewfinder -----------------------------------------------------------------

function Viewfinder({
  mode,
  simCamera,
  prompt,
  tips,
  label,
  now,
  onShot,
  onReportProblem,
  onClose,
  thumbs,
  onDone,
}: {
  mode: 'device' | 'simulation';
  simCamera: 'ok' | 'denied' | 'unavailable';
  prompt: string;
  tips: string[];
  label: string;
  now: () => string;
  onShot: (p: EvidenceFileMeta) => void;
  onReportProblem?: () => void;
  onClose: () => void;
  thumbs: EvidenceFileMeta[];
  onDone?: () => void;
}) {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [status, setStatus] = React.useState<'starting' | 'live' | 'paused' | CameraFailure>('starting');
  const [attempt, setAttempt] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [showTips, setShowTips] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    // Read the element only once the stream is ready: after a failure the <video> is re-mounted.
    let attached: HTMLVideoElement | null = null;
    if (mode === 'simulation') {
      setStatus(simCamera === 'ok' ? 'live' : simCamera);
      return;
    }
    setStatus('starting');
    openRearCamera()
      .then(async (stream) => {
        if (cancelled) return stopStream(stream);
        streamRef.current = stream;
        stream.getVideoTracks()[0]?.addEventListener('ended', () => setStatus('interrupted'));
        const video = videoRef.current;
        if (video) {
          attached = video;
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            /* autoplay with muted+playsInline normally succeeds */
          }
        }
        if (!cancelled) setStatus('live');
      })
      .catch((e) => {
        if (!cancelled) setStatus(e instanceof CameraError ? e.kind : 'unavailable');
      });
    return () => {
      cancelled = true;
      stopStream(streamRef.current);
      streamRef.current = null;
      if (attached) attached.srcObject = null;
    };
  }, [mode, simCamera, attempt]);

  // Release the camera when the app goes to the background.
  React.useEffect(() => {
    if (mode !== 'device') return;
    const onVis = () => {
      if (document.visibilityState === 'hidden' && streamRef.current) {
        stopStream(streamRef.current);
        streamRef.current = null;
        setStatus('paused');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [mode]);

  async function shoot() {
    if (busy || status !== 'live') return;
    setBusy(true);
    try {
      if (mode === 'simulation') {
        onShot(simulatedPhoto(label, now()));
      } else {
        const { blob, width, height } = await grabFrame(videoRef.current!);
        onShot(registerCameraBlob(blob, { label, capturedAt: now(), width, height }));
      }
    } catch (e) {
      setStatus(e instanceof CameraError ? e.kind : 'interrupted');
    } finally {
      setBusy(false);
    }
  }

  const failed = status !== 'starting' && status !== 'live' && status !== 'paused';
  if (failed || status === 'paused') {
    const kind = status === 'paused' ? null : (status as CameraFailure);
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center" role="alert">
        <CameraSlash size={44} className="text-white/80" aria-hidden />
        <p className="mt-4 text-[20px] font-semibold">{kind ? t(`cam.${kind}.title` as StringKey) : t('capture.paused')}</p>
        <p className="mt-2 max-w-sm text-white/80">{kind ? t(`cam.${kind}.body` as StringKey) : t('capture.pausedBody')}</p>
        {kind === 'denied' && (
          <ul className="mt-3 max-w-sm space-y-1 text-[13px] text-white/70">
            <li>{t('help.allowAndroid')}</li>
            <li>{t('help.allowIphone')}</li>
          </ul>
        )}
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          <Button size="lg" onClick={() => setAttempt((a) => a + 1)}>
            {kind ? t('cam.retry') : t('capture.resume')}
          </Button>
          {onReportProblem && (
            <Button size="lg" variant="secondary" className="border-white/30 bg-transparent text-white hover:bg-white/10" onClick={onReportProblem}>
              Report a problem
            </Button>
          )}
          <Button variant="ghost" className="text-white hover:bg-white/10" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
        {mode === 'device' ? (
          <video ref={videoRef} className="h-full w-full object-cover" playsInline muted autoPlay aria-label="Camera preview" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#1b232b]" aria-label={t('capture.simViewfinder')} role="img">
            <FakeDocThumb label={t('capture.simViewfinder')} className="h-[62%] max-h-[420px] w-auto aspect-[3/4]" />
          </div>
        )}
        {status === 'starting' && <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-white/85">{t('capture.starting')}</p>}
        <div className="pointer-events-none absolute inset-x-6 bottom-6 top-6 rounded-[18px] border-2 border-white/40" aria-hidden />
      </div>
      <div className="bg-[#0d1217] px-4 pb-[calc(14px+var(--safe-bottom))] pt-3">
        <p className="text-center text-[16px] font-medium leading-snug" aria-live="polite">
          {prompt}
        </p>
        {showTips && (
          <ul className="mx-auto mt-2 max-w-sm space-y-1 text-[14px] text-white/80">
            {tips.map((tip) => (
              <li key={tip} className="flex gap-2">
                <CheckCircle size={16} className="mt-0.5 shrink-0 text-white/70" aria-hidden /> {tip}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden" aria-label={`${thumbs.length} photos taken`}>
            {thumbs.slice(-3).map((f) => (
              <PhotoThumb key={f.id} file={{ ...f, label: undefined }} className="h-12 w-9 shrink-0 border-white/30" />
            ))}
          </div>
          <button
            type="button"
            onClick={shoot}
            disabled={status !== 'live' || busy}
            aria-label={`${t('capture.shutter')}: ${label}`}
            className="inline-flex h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white bg-white/15 transition active:scale-95 disabled:opacity-40"
          >
            <span className="h-[58px] w-[58px] rounded-full bg-white" />
          </button>
          <div className="flex justify-end">
            {onDone && (
              <Button variant="ghost" className="text-white hover:bg-white/10" onClick={onDone}>
                Review
              </Button>
            )}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-x-2">
          <Button variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={() => setShowTips((s) => !s)} aria-expanded={showTips}>
            {t('capture.tips')}
          </Button>
          {onReportProblem && (
            <Button variant="ghost" size="sm" className="text-white/90 hover:bg-white/10" onClick={onReportProblem}>
              {t('capture.cantTake')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

const NOTHING: StepVerification = {
  photo: { required: false, min: 0, max: 0, subject: 'problem', tips: [] },
  location: { required: false, toleranceM: 0, maxAccuracyM: 0, maxReadingAgeSec: 0 },
};

/** Shown when Arth cancels or reassigns the job while the camera is open. */
export function RevokedCapture({ onClose }: { onClose: () => void }) {
  return <FieldCapture title="Proof" verification={NOTHING} slots={[]} submitLabel="" onSubmit={() => false} onClose={onClose} revoked />;
}

/** Photo-only capture (no location) for problem reports. */
export const PROBLEM_PHOTO: StepVerification = {
  photo: { required: true, min: 1, max: 1, subject: 'problem', tips: ['Show the notice or counter', 'Avoid people’s faces'] },
  location: { required: false, toleranceM: 0, maxAccuracyM: 0, maxReadingAgeSec: 0 },
};
